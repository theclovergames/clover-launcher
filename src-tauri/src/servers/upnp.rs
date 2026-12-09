//! Accès direct par la box (UPnP), premier choix d'un serveur public : le port du serveur est
//! ouvert sur la box le temps qu'il tourne, et les joueurs le rejoignent par l'adresse IP publique
//! de la box, sans détour ni service extérieur. Cette adresse est alors visible des joueurs.

use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::time::Duration;

use igd_next::aio::tokio::{search_gateway, Tokio};
use igd_next::aio::Gateway;
use igd_next::{GatewayIpVersion, PortMappingProtocol, SearchOptions};

/// Une box UPnP répond en quelques dizaines de millisecondes : au-delà, il n'y en a pas.
const SEARCH: Duration = Duration::from_secs(3);

/// Fait passer les serveurs publics des tests par playit.gg, même derrière une box UPnP.
#[cfg(test)]
pub static SKIP: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Port ouvert sur la box pour un serveur lancé.
pub struct Mapping {
    gateway: Gateway<Tokio>,
    port: u16,
    pub address: String,
}

/// Ouvre `port` (TCP) sur la box vers ce PC. Refusé derrière une box sans UPnP, ou dont l'adresse
/// n'est pas joignable depuis Internet (CGNAT de l'opérateur, box derrière une autre box).
pub async fn open(port: u16) -> Result<Mapping, String> {
    #[cfg(test)]
    if SKIP.load(std::sync::atomic::Ordering::Relaxed) {
        return Err("UPnP écarté par le test".into());
    }
    let mut options = SearchOptions::default();
    options.timeout = Some(SEARCH);
    options.single_search_timeout = Some(SEARCH);
    options.gateway_ip_version = GatewayIpVersion::V4;
    let gateway = search_gateway(options).await.map_err(|e| format!("pas de box UPnP ({e})"))?;
    let external = gateway.get_external_ip().await.map_err(|e| format!("adresse de la box illisible ({e})"))?;
    if !reachable(external) {
        return Err(format!("adresse de la box non joignable depuis Internet ({external})"));
    }
    let local = local_ip(gateway.addr).ok_or("adresse locale introuvable")?;
    // Bail permanent (0) : retiré à l'arrêt du serveur ; s'il reste après un plantage, rien
    // n'écoute plus derrière ce port.
    gateway
        .add_port(PortMappingProtocol::TCP, port, SocketAddr::new(local, port), 0, "Clover Launcher")
        .await
        .map_err(|e| format!("port refusé par la box ({e})"))?;
    Ok(Mapping { address: address(external, port), gateway, port })
}

impl Mapping {
    pub async fn close(self) {
        if let Err(error) = self.gateway.remove_port(PortMappingProtocol::TCP, self.port).await {
            eprintln!("[serveurs] port {} non refermé sur la box : {error}", self.port);
        }
    }
}

/// Adresse de ce PC vue par la box (UDP sans envoi : le système choisit l'interface).
fn local_ip(gateway: SocketAddr) -> Option<IpAddr> {
    let socket = UdpSocket::bind(("0.0.0.0", 0)).ok()?;
    socket.connect(gateway).ok()?;
    Some(socket.local_addr().ok()?.ip())
}

/// Adresse publique, joignable depuis Internet : ni privée, ni partagée par l'opérateur (CGNAT,
/// 100.64.0.0/10).
fn reachable(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, ..] = ip.octets();
            !(ip.is_private() || ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() || ip.is_broadcast() || ip.is_documentation() || (a == 100 && b & 0xc0 == 64))
        }
        IpAddr::V6(_) => false,
    }
}

/// Adresse à taper dans le jeu : sans port quand c'est celui par défaut.
fn address(ip: IpAddr, port: u16) -> String {
    if port == 25565 { ip.to_string() } else { format!("{ip}:{port}") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_public_addresses_are_reachable() {
        assert!(reachable([86, 247, 12, 3].into()));
        for ip in [[192, 168, 1, 254], [10, 0, 0, 1], [100, 64, 0, 1], [100, 127, 255, 1], [127, 0, 0, 1], [0, 0, 0, 0]] {
            assert!(!reachable(ip.into()), "{ip:?}");
        }
        assert!(reachable([100, 128, 0, 1].into()));
    }

    /// Ouvre puis referme un port sur la box du réseau courant.
    #[tokio::test]
    #[ignore = "box UPnP"]
    async fn opens_and_closes_a_port_on_the_box() {
        let mapping = open(25_999).await.expect("port ouvert");
        println!("OUVERT {}", mapping.address);
        mapping.close().await;
    }

    #[test]
    fn default_port_is_left_out() {
        assert_eq!(address([86, 247, 12, 3].into(), 25565), "86.247.12.3");
        assert_eq!(address([86, 247, 12, 3].into(), 25570), "86.247.12.3:25570");
    }
}
