use std::{
    env,
    io::{Read, Write},
    net::Shutdown,
    os::unix::net::UnixStream,
    path::{Path, PathBuf},
    time::Duration,
};

use discord_rich_presence::{error::Error, DiscordIpc};
use serde_json::json;

const IO_TIMEOUT: Duration = Duration::from_secs(2);
const SOCKET_DIRS: &[&str] = &[
    "",
    "app/com.discordapp.Discord",
    "app/dev.vencord.Vesktop",
    ".flatpak/com.discordapp.Discord/xdg-run",
    ".flatpak/dev.vencord.Vesktop/xdg-run",
    "snap.discord-canary",
    "snap.discord",
];

/// Conserve le protocole de discord-rich-presence avec des délais sur le socket Unix.
pub(super) struct DiscordIpcClient {
    client_id: &'static str,
    stream: Option<UnixStream>,
}

impl DiscordIpcClient {
    pub(super) fn new(client_id: &'static str) -> Self {
        Self { client_id, stream: None }
    }

    fn configure_stream(&mut self, stream: UnixStream) -> Result<(), Error> {
        stream.set_read_timeout(Some(IO_TIMEOUT)).map_err(Error::ReadError)?;
        stream.set_write_timeout(Some(IO_TIMEOUT)).map_err(Error::WriteError)?;
        self.stream = Some(stream);
        Ok(())
    }

    fn stream(&mut self) -> Result<&mut UnixStream, Error> {
        self.stream.as_mut().ok_or(Error::NotConnected)
    }
}

fn socket_path() -> Option<PathBuf> {
    for key in ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"] {
        let Some(value) = env::var_os(key) else { continue };
        let mut base = Path::new(&value);
        if key == "XDG_RUNTIME_DIR" && env::var_os("SNAP").is_some() {
            let Some(parent) = base.parent() else { continue };
            base = parent;
        }
        for index in 0..10 {
            let name = format!("discord-ipc-{index}");
            for directory in SOCKET_DIRS {
                let path = base.join(directory).join(&name);
                if path.exists() {
                    return Some(path);
                }
            }
        }
    }
    None
}

impl DiscordIpc for DiscordIpcClient {
    fn get_client_id(&self) -> &str {
        self.client_id
    }

    fn connect_ipc(&mut self) -> Result<(), Error> {
        let path = socket_path().ok_or(Error::IPCNotFound)?;
        let stream = UnixStream::connect(path).map_err(|_| Error::IPCConnectionFailed)?;
        self.configure_stream(stream)
    }

    fn read(&mut self, buffer: &mut [u8]) -> Result<(), Error> {
        self.stream()?.read_exact(buffer).map_err(Error::ReadError)
    }

    fn write(&mut self, data: &[u8]) -> Result<(), Error> {
        self.stream()?.write_all(data).map_err(Error::WriteError)
    }

    fn close(&mut self) -> Result<(), Error> {
        let _ = self.send(json!({}), 2);
        let stream = self.stream.take().ok_or(Error::NotConnected)?;
        let _ = stream.shutdown(Shutdown::Both);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::ErrorKind;

    #[test]
    fn silent_socket_times_out_during_handshake() {
        let (stream, _silent_peer) = UnixStream::pair().unwrap();
        let mut client = DiscordIpcClient::new("test");
        client.configure_stream(stream).unwrap();
        let result = client.send_handshake();
        assert!(matches!(result, Err(Error::ReadError(error)) if matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock)));
    }
}
