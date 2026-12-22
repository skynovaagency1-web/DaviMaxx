import type { Metadata } from "next";
import { LEGAL_UPDATED } from "@/lib/company";
import { CookieSettingsButton } from "@/components/CookieBanner";

export const metadata: Metadata = { title: "Cookies" };

const COOKIES = [
  ["sb-…-auth-token", "Garder votre session ouverte", "Nécessaire", "Session du compte"],
  ["davimax_demo", "Mode démo : retenir vos achats fictifs", "Nécessaire", "1 an"],
  ["davimax_parental", "Contrôle parental sur cet appareil", "Nécessaire", "2 ans"],
  ["davimax_consent", "Retenir votre choix sur les cookies", "Nécessaire", "6 mois"],
] as const;

export default function CookiesPage() {
  return (
    <>
      <h1>Cookies</h1>
      <p>Mise à jour : {LEGAL_UPDATED}.</p>
      <p>
        Davimaxx dépose lui-même uniquement des cookies <strong>strictement nécessaires</strong> au service, listés ci-dessous. Ils sont exemptés de consentement
        (article 82 de la loi Informatique et Libertés, lignes directrices de la CNIL). Les publicités de la formule gratuite sont décrites plus bas.
      </p>
      <table>
        <thead>
          <tr><th>Cookie</th><th>Rôle</th><th>Type</th><th>Durée</th></tr>
        </thead>
        <tbody>
          {COOKIES.map(([name, role, type, life]) => (
            <tr key={name}><td>{name}</td><td>{role}</td><td>{type}</td><td>{life}</td></tr>
          ))}
        </tbody>
      </table>
      <h2>Mesure d'audience et publicité</h2>
      <p>
        La formule gratuite de Davimaxx TV affiche de courtes publicités vidéo, fournies par une régie publicitaire (Google IMA). Sans votre accord, ces publicités
        ne sont pas personnalisées et la régie ne doit pas suivre votre navigation. La publicité personnalisée et toute mesure d'audience ne sont activées qu'après
        votre accord. Refuser est aussi simple qu'accepter, et vous pouvez changer d'avis à tout moment. Votre choix est conservé 6 mois.
      </p>
      <CookieSettingsButton />
    </>
  );
}
