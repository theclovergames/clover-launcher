import {
  ArrowUpRight,
  Bolt,
  Box,
  Check,
  Coins,
  CreditCard,
  Crown,
  Flame,
  Gem,
  Gift,
  Heart,
  KeyRound,
  Layers,
  LayoutGrid,
  Lock,
  type LucideIcon,
  Megaphone,
  Package,
  Rocket,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Sword,
  Tag,
  Target,
  Trophy,
  User,
  X,
  Zap,
} from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { PageHeader, SectionTitle } from "@/components/Page";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/PlayerStats";
import { Tabs } from "@/components/Tabs";
import { api } from "@/lib/api";
import { primaryButton, secondaryButton } from "@/lib/buttons";
import { NetworkHead } from "@/components/PlayerHead";
import { shortWhen } from "@/lib/messages";
import type { OpenProduct } from "@/lib/routes";
import { openLink, safeHtml } from "@/lib/safe-html";
import { bySection, comparison, formatCoins, formatCredits, formatEuros, gamePrices, goalPercent, isGiftName, kindLabel, priceLabel, priceLabels } from "@/lib/shop";
import { SITE_URL, VOTE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { type Confirmation, ConfirmDialog } from "@/screens/Dialogs";
import type { ShopAccount, ShopBadge, ShopCatalog, ShopCategory, ShopFeature, ShopProduct } from "@/types";

/** Icônes proposées pour une catégorie par l'administration du site (`shop-ui.ts`), par leur nom. */
const ICONS: Record<string, LucideIcon> = { Bolt, Box, Crown, Flame, Gem, Gift, Heart, KeyRound, Layers, Package, Rocket, Shield, Sparkles, Star, Sword, Tag, Trophy, Zap };

/** Couleurs des catégories du site, par clé. */
const COLORS: Record<string, string> = {
  yellow: "#eab308",
  purple: "#a855f7",
  blue: "#3b82f6",
  green: "#22c55e",
  red: "#ef4444",
  pink: "#ec4899",
  orange: "#f97316",
  gray: "#6b7280",
};

const BADGES: Record<ShopBadge, { label: string; color: string }> = {
  popular: { label: "Populaire", color: "var(--accent)" },
  "best-offer": { label: "Best-seller", color: "var(--primary)" },
  new: { label: "Nouveau", color: "var(--lapis)" },
  sale: { label: "Promo", color: "var(--error)" },
};

type Services = Pick<typeof api, "shopCatalog" | "shopProduct" | "shopCheckout" | "shopPayCredits" | "shopPayPieces">;

/** Monnaies du jeu payables ici : crédits achetés en euros, pièces gagnées en jeu. */
type Currency = "credits" | "pieces";
const CURRENCIES: Record<Currency, { format: (amount: number) => string; Icon: LucideIcon; noun: string; hint: string }> = {
  credits: { format: formatCredits, Icon: Gem, noun: "crédits", hint: "Tes crédits, achetés en euros" },
  pieces: { format: formatCoins, Icon: Coins, noun: "pièces", hint: "Tes pièces, gagnées en jeu" },
};

type Props = {
  /** Même solde et mêmes restrictions que dans la barre du compte. */
  account: ShopAccount | null;
  accountError: string | null;
  onRefreshAccount: () => void;
  /** Slug de la catégorie ouverte ; toutes sinon. */
  category?: string;
  /** Fiche ouverte. */
  product?: OpenProduct;
  onCategory: (slug: string) => void;
  onOpenProduct: (product: OpenProduct) => void;
  onOpenPlayer: (name: string) => void;
  onOpenLink: (url: string) => void;
  onNotice: (message: string) => void;
  services?: Services;
};

const colorOf = (category: ShopCategory | undefined) => (category?.color && COLORS[category.color]) || "var(--primary)";
const iconOf = (category: ShopCategory | undefined) => (category?.icon && ICONS[category.icon]) || Package;

function BadgeTag({ badge, className }: { badge: ShopBadge; className?: string }) {
  const { label, color } = BADGES[badge];
  return (
    <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase", className)} style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, var(--sunken))` }}>
      {label}
    </span>
  );
}

/** Image du produit, ou l'icône de sa catégorie, sur un fond de sa couleur. */
function ProductArt({ product, category, className, iconClass }: { product: ShopProduct; category: ShopCategory | undefined; className?: string; iconClass?: string }) {
  const color = colorOf(category);
  const Icon = iconOf(category);
  return (
    <div className={cn("relative grid place-items-center overflow-hidden", className)} style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${color} 22%, transparent), transparent 75%)` }}>
      {product.imageUrl ? (
        <img src={product.imageUrl} alt="" loading="lazy" draggable={false} className="absolute h-[84%] w-[84%] object-contain drop-shadow-[0_8px_18px_rgb(0_0_0/0.45)]" />
      ) : (
        <Icon className={cn("size-12", iconClass)} style={{ color }} aria-hidden />
      )}
    </div>
  );
}

/** Prix principal (euros, sinon crédits, sinon pièces) et les autres moyens de paiement. */
function Price({ product, catalog, large }: { product: ShopProduct; catalog: ShopCatalog; large?: boolean }) {
  const main = priceLabels(product, catalog)[0];
  const prices = gamePrices(product, catalog);
  const alternatives = (["credits", "pieces"] as const).flatMap((currency) => {
    const amount = prices[currency];
    return amount === null ? [] : [{ currency, amount }];
  }).slice(product.euro ? 0 : 1);
  return (
    <div className="flex flex-col gap-1.5 tabular-nums">
      <span className={cn("font-display leading-none", large ? "text-[30px]" : "text-lg")}>{main}</span>
      {alternatives.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>ou</span>
          {alternatives.map(({ currency, amount }) => {
            const { format, Icon } = CURRENCIES[currency];
            return (
              <span key={currency} title={format(amount)} className="flex items-center gap-1 whitespace-nowrap">
                <Icon className={cn("size-3.5", currency === "credits" ? "text-[var(--lapis)]" : "text-accent")} aria-hidden />
                {large ? format(amount) : <><span aria-hidden>{amount.toLocaleString("fr-FR")}</span><span className="sr-only">{format(amount)}</span></>}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProductCard({ product, catalog, blocked, onOpen }: { product: ShopProduct; catalog: ShopCatalog; blocked: string | undefined; onOpen: () => void }) {
  const category = catalog.categories.find((entry) => entry.slug === product.category);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-w-0 flex-col overflow-hidden panel text-left transition-[border-color,transform] hover:border-primary/60 motion-safe:hover:-translate-y-0.5"
    >
      <div className="relative w-full">
        <ProductArt product={product} category={category} className="h-32" />
        {product.badge && !blocked && <BadgeTag badge={product.badge} className="absolute top-2 left-2" />}
        {blocked && (
          <span title={blocked} className="absolute top-2 right-2 flex items-center gap-1 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white/85">
            <Lock className="size-3" aria-hidden />
            {blocked.length > 26 ? "Achat pour soi bloqué" : blocked}
          </span>
        )}
      </div>
      <div className="flex w-full min-w-0 flex-1 flex-col gap-1.5 p-3.5">
        <p className="font-bold wrap-anywhere">{product.name}</p>
        <div className="mt-auto pt-2">
          <Price product={product} catalog={catalog} />
        </div>
      </div>
    </button>
  );
}

function FeatureValue({ value }: { value: ShopFeature["value"] | null }) {
  if (value === true) return <Check className="mx-auto size-4 text-primary" aria-label="Inclus" />;
  if (value === false || value === null) return <X className="mx-auto size-4 text-muted-foreground/50" aria-label="Non inclus" />;
  return <span className="font-semibold">{value}</span>;
}

function Comparison({ products, catalog, onOpen }: { products: ShopProduct[]; catalog: ShopCatalog; onOpen: (product: ShopProduct) => void }) {
  const table = comparison(products);
  if (!table) return null;
  return (
    <section aria-label="Comparer" className="flex flex-col gap-3">
      <SectionTitle icon={Layers}>Comparer</SectionTitle>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full border-collapse text-[13px]">
          <thead className="bg-sunken">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-left text-xs font-semibold text-muted-foreground">
                Avantage
              </th>
              {table.products.map((product) => (
                <th key={product.id} scope="col" className={cn("px-3 py-2.5 text-center", product.badge === "popular" && "bg-primary/[0.08]")}>
                  <button type="button" onClick={() => onOpen(product)} className="flex w-full flex-col items-center gap-0.5 hover:underline">
                    <span className="font-bold">{product.name}</span>
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">{priceLabels(product, catalog)[0]}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.label} className="border-t border-border">
                <th scope="row" className="px-3 py-2 text-left font-semibold">
                  {row.label}
                </th>
                {row.values.map((value, index) => (
                  <td key={table.products[index].id} className={cn("px-3 py-2 text-center", table.products[index].badge === "popular" && "bg-primary/[0.08]")}>
                    <FeatureValue value={value} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Panel({ title, Icon, children }: { title: string; Icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 panel p-4">
      <SectionTitle icon={Icon}>{title}</SectionTitle>
      {children}
    </section>
  );
}

/** Objectif du mois, meilleur soutien et derniers achats, comme dans la colonne de la boutique du site. */
function Community({ catalog, onOpenPlayer }: { catalog: ShopCatalog; onOpenPlayer: (name: string) => void }) {
  const { goal, topBuyer, recent } = catalog;
  const now = Date.now();
  return (
    <>
      {goal && (
        <Panel title="Objectif du mois" Icon={Target}>
          {goal.label !== "Objectif du mois" && <p className="text-sm font-semibold">{goal.label}</p>}
          <div className="h-2.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalPercent(goal)} aria-label={goal.label}>
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${goalPercent(goal)}%` }} />
          </div>
          <p className="flex justify-between text-xs text-muted-foreground tabular-nums">
            <span>{formatEuros(Math.round(goal.current * 100))}</span>
            <span>
              {goalPercent(goal)} % de {formatEuros(Math.round(goal.target * 100))}
            </span>
          </p>
        </Panel>
      )}
      {topBuyer && (
        <Panel title="Meilleur soutien du mois" Icon={Crown}>
          <button type="button" onClick={() => onOpenPlayer(topBuyer.name)} className="group flex items-center gap-3 text-left">
            <NetworkHead name={topBuyer.name} size={36} />
            <span className="font-bold group-hover:underline">{topBuyer.name}</span>
          </button>
        </Panel>
      )}
      {recent.length > 0 && (
        <Panel title="Derniers achats" Icon={Gift}>
          <ul className="flex flex-col gap-2.5">
            {recent.map((order, index) => {
              const at = Date.parse(order.at);
              return (
                <li key={`${order.name}-${order.at}-${index}`} className="flex items-center gap-2.5 text-[13px]">
                  <button type="button" onClick={() => onOpenPlayer(order.name)} title={`Voir le profil de ${order.name}`} className="shrink-0">
                    <NetworkHead name={order.name} size={28} loading="lazy" />
                  </button>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate font-bold">{order.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{order.product}</span>
                  </span>
                  {Number.isFinite(at) && <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{shortWhen(at, now)}</span>}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </>
  );
}

function Balance({ currency, account, error }: { currency: Currency; account: ShopAccount | null; error: string | null }) {
  const { format, Icon, hint } = CURRENCIES[currency];
  const balance = account?.[currency] ?? null;
  return (
    <span
      title={error ?? (balance === null ? "Solde indisponible pour le moment" : hint)}
      className="flex h-9 items-center gap-2 rounded-md border border-border bg-sunken px-3 text-[13px] font-semibold tabular-nums"
    >
      <Icon className="size-4 text-accent" aria-hidden />
      {account === null && !error ? <Skeleton className="h-3.5 w-16" /> : balance === null ? "—" : format(balance)}
    </span>
  );
}

/** Achat d'un produit : pour soi ou en cadeau, en euros (Stripe Checkout), en crédits ou en pièces. */
function Purchase(props: { product: ShopProduct; catalog: ShopCatalog; account: ShopAccount | null; accountError: string | null; services: Services; onNotice: (message: string) => void; onPaid: () => void }) {
  const { product, catalog, account, services } = props;
  const [target, setTarget] = useState<"me" | "gift">("me");
  const [gift, setGift] = useState("");
  const [busy, setBusy] = useState<"euro" | Currency | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const prices = gamePrices(product, catalog);
  const giftName = gift.trim();
  const forGift = target === "gift";
  const blocked = forGift ? undefined : account?.blocked[product.id];
  const recipientReady = !forGift || isGiftName(giftName);
  /** Monnaies du jeu où le produit se paie, avec son prix, le solde et ce qu'il manque. */
  const payable = (["credits", "pieces"] as const).flatMap((currency) => {
    const price = prices[currency];
    const balance = account?.[currency] ?? null;
    return price === null ? [] : [{ currency, price, balance, missing: balance !== null && balance < price ? price - balance : 0 }];
  });
  const ready = recipientReady && !blocked && busy === null;
  const recipient = forGift ? giftName : null;
  const whom = forGift ? `pour ${giftName}` : "pour toi";

  const payEuros = async (browser = false) => {
    if (!ready) return;
    setBusy("euro");
    setError(null);
    try {
      const outcome = await services.shopCheckout(product.id, recipient, browser);
      if (outcome === "browser") {
        props.onNotice("Paiement ouvert dans ton navigateur.");
      } else if (outcome === "cancelled") {
        props.onNotice("Paiement annulé.");
      } else {
        props.onPaid();
        props.onNotice(outcome === "returned" ? "Retour de Stripe. La livraison aura lieu après confirmation du paiement." : "Fenêtre de paiement fermée.");
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(null);
    }
  };

  const pay = async (currency: Currency) => {
    const { format } = CURRENCIES[currency];
    setBusy(currency);
    setError(null);
    try {
      const paid = await (currency === "credits" ? services.shopPayCredits(product.id, recipient) : services.shopPayPieces(product.id, recipient));
      props.onNotice(`${paid.productName || product.name} acheté ${whom} contre ${format(paid.amount)}${paid.remaining !== null ? `, il te reste ${format(paid.remaining)}` : ""}.`);
      props.onPaid();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(null);
    }
  };

  const ask = ({ currency, price, balance }: (typeof payable)[number]) => {
    const { format, noun } = CURRENCIES[currency];
    setConfirm({
      title: `Payer ${format(price)} ?`,
      description: `${product.name} ${whom}. Le montant est retiré de ton solde de ${noun} et l'achat arrive aussitôt en jeu.`,
      detail: balance !== null ? `Solde après l'achat : ${format(balance - price)}` : undefined,
      confirm: "Payer",
      action: "pay",
      onConfirm: () => void pay(currency),
    });
  };

  return (
    <section aria-label="Acheter" className="flex flex-col gap-4 panel p-5">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold text-muted-foreground">{kindLabel(product)}</span>
        <Price product={product} catalog={catalog} large />
      </div>

      <Tabs
        label="Destinataire"
        value={target}
        onChange={(value) => {
          if (busy) return;
          setTarget(value);
          setError(null);
        }}
        items={[
          { id: "me", label: "Pour moi", Icon: User },
          { id: "gift", label: "Offrir", Icon: Gift },
        ]}
      />
      {forGift && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">Pseudo du joueur</span>
          <input
            disabled={!!busy}
            value={gift}
            onChange={(event) => setGift(event.target.value)}
            maxLength={16}
            spellCheck={false}
            autoComplete="off"
            placeholder="Pseudo Minecraft"
            className="h-10 w-full rounded-md border border-border bg-sunken px-3 text-sm text-foreground outline-none select-text placeholder:text-muted-foreground/70 focus:border-accent"
          />
          {giftName && !isGiftName(giftName) && <span className="text-[11px] text-error">3 à 16 lettres, chiffres ou « _ ».</span>}
        </label>
      )}

      {blocked && (
        <p className="flex items-start gap-2 rounded-md border border-border bg-sunken px-3 py-2.5 text-[13px]">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {blocked}
        </p>
      )}

      <div className="flex flex-col gap-2">
        {product.euro && (
          <button type="button" onClick={() => void payEuros()} disabled={!ready} className={cn(primaryButton, "h-10")}>
            {busy === "euro" ? <Spinner className="size-4" aria-hidden /> : <CreditCard className="size-4" aria-hidden />}
            {busy === "euro" ? "Paiement en cours…" : `Payer ${priceLabel(product)}`}
          </button>
        )}
        {payable.map((option, index) => {
          const { format, Icon } = CURRENCIES[option.currency];
          return (
            <button key={option.currency} type="button" onClick={() => ask(option)} disabled={!ready || option.missing > 0} className={cn(product.euro || index > 0 ? secondaryButton : primaryButton, "h-10")}>
              {busy === option.currency ? <Spinner className="size-4" aria-hidden /> : <Icon className="size-4" aria-hidden />}
              Payer {format(option.price)}
            </button>
          );
        })}
        {!product.euro && payable.length === 0 && <p className="text-[13px] text-muted-foreground">Ce produit ne s'achète pas depuis le launcher pour le moment.</p>}
      </div>

      {error && (
        <p role="alert" className="text-[13px] text-error">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-1 border-t border-border pt-3 text-[11px] leading-snug text-muted-foreground">
        {props.accountError && payable.length > 0 ? (
          <span>{props.accountError}</span>
        ) : (
          payable.map(({ currency, balance, missing }) => {
            const { format, noun } = CURRENCIES[currency];
            return (
              <span key={currency} className="tabular-nums">
                {balance === null ? `Solde de ${noun} indisponible pour le moment.` : `Ton solde : ${format(balance)}${missing > 0 ? ` · il te manque ${format(missing)}` : ""}`}
              </span>
            );
          })
        )}
        {product.euro && (
          <div className="mt-1 flex flex-col items-start gap-2 text-xs">
            <span className="flex items-center gap-1.5"><Lock className="size-3.5 shrink-0" aria-hidden />Stripe sécurise le paiement dans Clover.</span>
            <button type="button" disabled={!ready} onClick={() => void payEuros(true)} className="flex items-center gap-1 font-semibold text-primary enabled:hover:underline disabled:opacity-50">
              Payer dans mon navigateur <ArrowUpRight className="size-3.5" aria-hidden />
            </button>
          </div>
        )}
      </div>
      <ConfirmDialog ask={confirm} onClose={() => setConfirm(null)} />
    </section>
  );
}

/** Fiche d'un produit : image, avantages, texte complet du site, et l'achat. */
function ProductPage(props: { open: OpenProduct; catalog: ShopCatalog; account: ShopAccount | null; accountError: string | null; services: Services; onOpenLink: (url: string) => void; onNotice: (message: string) => void; onPaid: () => void }) {
  const { open, catalog, services } = props;
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [detail, setDetail] = useState<ShopProduct | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    services
      .shopProduct(open.id)
      .then((product) => live && setDetail(product))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [open.id, services, attempt]);
  const product = detail;
  const html = useMemo(() => (detail?.content ? safeHtml(detail.content) : ""), [detail]);

  if (failed) {
    return (
      <EmptyState className="mt-6" title="Fiche indisponible" hint="Impossible de vérifier le prix et la disponibilité de cet article."
        action={<button type="button" className={secondaryButton} onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>Réessayer</button>}
      />
    );
  }
  if (!product) {
    return detail === undefined ? (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-[320px]" />
      </div>
    ) : (
      <EmptyState className="mt-6" title="Produit introuvable" hint="Il n'est plus en vente. Retourne à la boutique pour voir les autres." />
    );
  }

  const category = catalog.categories.find((entry) => entry.slug === product.category);
  const included = product.features.filter((feature) => feature.value !== false);
  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_330px]">
      <div className="flex min-w-0 flex-col gap-5">
        <div className="relative">
          <ProductArt product={product} category={category} className="h-56 rounded-xl border border-border" iconClass="size-20" />
          {product.badge && <BadgeTag badge={product.badge} className="absolute top-3 left-3" />}
        </div>
        <header className="flex flex-col gap-2">
          {category && <span className="text-xs font-semibold text-muted-foreground">{category.name}</span>}
          <h1 className="page-title">{product.name}</h1>
          {product.description && <p className="text-sm whitespace-pre-line text-muted-foreground">{product.description}</p>}
        </header>
        {included.length > 0 && (
          <section aria-label="Avantages" className="grid gap-x-6 gap-y-2 panel p-4 sm:grid-cols-2">
            {included.map((feature) => (
              <p key={feature.label} className="flex items-center gap-2 text-[13px]">
                <Check className="size-4 shrink-0 text-primary" aria-hidden />
                <span className="min-w-0">
                  {feature.label}
                  {typeof feature.value === "string" && feature.value && <span className="font-semibold"> : {feature.value}</span>}
                </span>
              </p>
            ))}
          </section>
        )}
        {html && (
          <article
            className="prose prose-sm prose-invert max-w-none select-text prose-headings:font-display prose-headings:font-normal prose-a:text-primary prose-img:rounded-md"
            // Texte de l'éditeur du site, filtré par liste blanche (`safeHtml`).
            dangerouslySetInnerHTML={{ __html: html }}
            onClick={(event) => openLink(event, props.onOpenLink)}
            onAuxClick={(event) => openLink(event, props.onOpenLink)}
          />
        )}
      </div>
      <div className="md:sticky md:top-0">
        <Purchase
          key={product.id}
          product={product}
          catalog={catalog}
          account={props.account}
          accountError={props.accountError}
          services={services}
          onNotice={props.onNotice}
          onPaid={props.onPaid}
        />
      </div>
    </div>
  );
}

/** Catalogue du site et achat pour soi ou en cadeau. Les soldes sont partagés avec la barre du compte. */
export function ShopScreen({ account, accountError, onRefreshAccount, category: categorySlug, product: open, onCategory, onOpenProduct, onOpenPlayer, onOpenLink, onNotice, services = api }: Props) {
  const [catalog, setCatalog] = useState<ShopCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    services
      .shopCatalog()
      .then(setCatalog)
      .catch((reason) => setError(String(reason)));
  }, [services]);
  useEffect(load, [load]);

  if (error && !catalog) {
    return (
      <main className="flex min-h-0 flex-1 items-center justify-center px-10">
        <EmptyState
          className="w-full max-w-lg"
          title="Boutique indisponible"
          hint={error}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={load} className={secondaryButton}>
                <RotateCcw className="size-4" aria-hidden />
                Réessayer
              </button>
              <button type="button" onClick={() => onOpenLink(`${SITE_URL}/shop`)} className={secondaryButton}>
                Ouvrir sur le site
                <ArrowUpRight className="size-4" aria-hidden />
              </button>
            </div>
          }
        />
      </main>
    );
  }

  const openProduct = (product: ShopProduct) => onOpenProduct({ id: product.id, name: product.name });

  if (open) {
    return (
      <main className="min-h-0 flex-1 overflow-y-auto page-body">
        {catalog ? (
          <ProductPage
            key={open.id}
            open={open}
            catalog={catalog}
            account={account}
            accountError={accountError}
            services={services}
            onOpenLink={onOpenLink}
            onNotice={onNotice}
            onPaid={onRefreshAccount}
          />
        ) : (
          <Skeleton className="h-[420px]" />
        )}
      </main>
    );
  }

  const categories = catalog?.categories ?? [];
  const current = categories.find((entry) => entry.slug === categorySlug);
  const groups = (current ? [current] : categories).map((category) => ({
    category,
    products: catalog?.products.filter((product) => product.category === category.slug) ?? [],
  }));
  const showCommunity = catalog !== null && (catalog.goal !== null || catalog.topBuyer !== null || catalog.recent.length > 0);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto page-body">
      <PageHeader
        title="Boutique"
        subtitle="Pour toi ou à offrir à un autre joueur."
        actions={
          <>
            {catalog?.credits?.enabled && <Balance currency="credits" account={account} error={accountError} />}
            {catalog?.pieces?.enabled && <Balance currency="pieces" account={account} error={accountError} />}
            <button type="button" onClick={() => onOpenLink(`${SITE_URL}/shop`)} className={secondaryButton}>
              Voir sur le site
              <ArrowUpRight className="size-4" aria-hidden />
            </button>
          </>
        }
      />

      {!catalog ? (
        <div className="mt-6 flex flex-col gap-4">
          <Skeleton className="h-44" />
          <Skeleton className="h-10 w-96" />
          <div className="grid grid-cols-3 gap-4">
            <Skeleton className="h-60" />
            <Skeleton className="h-60" />
            <Skeleton className="h-60" />
          </div>
        </div>
      ) : catalog.products.length === 0 || !categories.length ? (
        <EmptyState className="mt-8" title="La boutique est vide pour le moment" hint="Les produits apparaîtront ici dès qu'ils seront en vente sur le site." />
      ) : (
        <>
          {catalog.banner && (
            <p className="mt-5 flex items-center gap-2.5 rounded-lg border border-accent/30 bg-accent/10 px-4 py-2.5 text-[13px]">
              <Megaphone className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="min-w-0 flex-1">{catalog.banner.text}</span>
              {catalog.banner.url && (
                <button type="button" onClick={() => onOpenLink(catalog.banner!.url!)} className="flex shrink-0 items-center gap-1 text-xs font-semibold hover:underline">
                  En savoir plus
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </button>
              )}
            </p>
          )}
          <div className="mt-5 flex flex-col gap-6">
            <Tabs
              label="Catégories"
              value={current?.slug ?? ""}
              onChange={onCategory}
              items={[
                { id: "", label: "Tout", Icon: LayoutGrid, count: catalog.products.length },
                ...categories.map((entry) => ({ id: entry.slug, label: entry.name, Icon: iconOf(entry) })),
              ]}
            />
            {groups.map(({ category, products }) => (
              <section key={category.slug} aria-label={category.name} className="@container flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionTitle icon={iconOf(category)}>{category.name}</SectionTitle>
                  {current && category.slug !== "cles" && category.description ? (
                    <p className="text-[13px] text-muted-foreground">{category.description}</p>
                  ) : !current && comparison(products) && (
                    <button type="button" onClick={() => onCategory(category.slug)} className="flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
                      <Layers className="size-3.5" aria-hidden /> Comparer
                    </button>
                  )}
                </div>
                {products.length === 0 && <EmptyState title="Rien dans cette catégorie" hint="Choisis une autre catégorie." />}
                {bySection(products).map((group) => (
                  <div key={group.section ?? ""} className="flex flex-col gap-3">
                    {group.section && group.section !== category.name && <SectionTitle>{group.section}</SectionTitle>}
                    <div className="grid grid-cols-2 gap-3 @[740px]:grid-cols-4">
                      {group.products.map((product) => (
                        <ProductCard key={product.id} product={product} catalog={catalog} blocked={account?.blocked[product.id]} onOpen={() => openProduct(product)} />
                      ))}
                    </div>
                  </div>
                ))}
                {category.slug === "cles" && category.description && (
                  <div className="flex flex-wrap items-center gap-3 panel px-4 py-3">
                    <img src={`${SITE_URL}/shop/cle-vote.webp`} loading="lazy" alt="" className="size-14 object-contain" />
                    <div className="min-w-40 flex-1">
                      <p className="text-sm font-bold">{category.description}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Retrouve tes clés en jeu avec <code className="select-text text-foreground">/gadget keys</code>.</p>
                    </div>
                    <button type="button" className={secondaryButton} onClick={() => onOpenLink(VOTE_URL)}>
                      Voter <ArrowUpRight className="size-3.5" aria-hidden />
                    </button>
                  </div>
                )}
                {current && <Comparison products={products} catalog={catalog} onOpen={openProduct} />}
              </section>
            ))}
            {showCommunity && (
              <aside aria-label="Communauté" className="grid items-start gap-4 sm:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
                <Community catalog={catalog} onOpenPlayer={onOpenPlayer} />
              </aside>
            )}
          </div>
        </>
      )}
    </main>
  );
}
