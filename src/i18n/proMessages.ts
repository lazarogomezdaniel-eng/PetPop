import type { Locale } from '../engine/types';

/**
 * Copy for the in-app store (Google Play / Amazon Appstore) freemium flow.
 * Kept separate from messages.ts so the web/Stripe dictionary stays untouched.
 */
export interface ProMessages {
  badgeFree: string;
  badgePro: string;
  lockedBadge: string;
  title: string;
  subtitle: string;
  oneTime: string;
  features: string[];
  buyCta: string;
  buying: string;
  restoreCta: string;
  restoring: string;
  close: string;
  unlockedToast: string;
  restoredToast: string;
  pendingToast: string;
  purchaseError: string;
  restoreNone: string;
  restoreError: string;
  billingUnavailable: string;
  lockedStyleHint: string;
  freePngExport: string;
  exportProHeading: string;
  exportProDesc: string;
  savedTo: string;
  saveError: string;
  privacyLink: string;
  termsLink: string;
  back: string;
  privacyTitle: string;
  privacySections: { heading: string; body: string }[];
  termsTitle: string;
  termsSections: { heading: string; body: string }[];
}

export const PRO_MESSAGES: Record<Locale, ProMessages> = {
  es: {
    badgeFree: 'Pro',
    badgePro: 'Pro ✓',
    lockedBadge: '🔒 Pro',
    title: 'PopPet Pro',
    subtitle: 'Un único pago. Tuyo para siempre, sin suscripciones.',
    oneTime: 'Pago único',
    features: [
      'Los 11 estilos artísticos desbloqueados (Eco, Fluido, Estriado, Tinta, Rasgado, Viento, Matriz RGB y más)',
      'Las 8 paletas de color profesionales en Low Poly y ajustes avanzados',
      'Sin marca de agua en el lienzo ni en ninguna exportación',
      'PNG Ultra HD (3× / 300 DPI), SVG vectorial, Stories 9:16 y Multimarco PDF',
    ],
    buyCta: 'Desbloquear Pro',
    buying: 'Abriendo la tienda…',
    restoreCta: 'Restaurar compras',
    restoring: 'Comprobando…',
    close: 'Cerrar',
    unlockedToast: '¡PopPet Pro activado! Todos los estilos y exportaciones HD desbloqueados.',
    restoredToast: 'Compra restaurada. PopPet Pro está activo.',
    pendingToast:
      'Tu compra está pendiente de confirmación en la tienda. PopPet Pro se activará automáticamente en cuanto se complete el pago.',
    purchaseError: 'No se pudo completar la compra en la tienda. Inténtalo de nuevo.',
    restoreNone: 'No se encontraron compras previas activas.',
    restoreError: 'No se pudieron verificar tus compras en la tienda.',
    billingUnavailable: 'El servicio de compras de la tienda no está disponible en este momento.',
    lockedStyleHint: 'Estilo Pro',
    freePngExport: 'PNG Gratis (con marca de agua)',
    exportProHeading: 'Exportaciones profesionales',
    exportProDesc: 'Desbloquea los 11 motores, PNG Ultra HD, SVG, Stories y Multimarco sin marca de agua.',
    savedTo: 'Guardado en',
    saveError: 'No se pudo guardar el archivo.',
    privacyLink: 'Privacidad',
    termsLink: 'Términos',
    back: 'Volver',
    privacyTitle: 'Política de Privacidad — PopPet',
    privacySections: [
      {
        heading: 'Procesamiento 100 % local',
        body: 'PopPet procesa todos tus retratos directamente en tu dispositivo. Nunca subimos, almacenamos ni enviamos tus fotos a servidores externos.',
      },
      {
        heading: 'Datos que no recopilamos',
        body: 'Las fotos de tu galería o cámara permanecen exclusivamente en tu dispositivo. No requerimos cuenta de usuario ni usamos rastreadores analíticos o SDKs de publicidad.',
      },
      {
        heading: 'Compras integradas',
        body: 'PopPet Pro es una compra única gestionada de forma segura por Google Play o Amazon Appstore. Solo guardamos el estado de desbloqueo en tu dispositivo.',
      },
      {
        heading: 'Permisos y contacto',
        body: 'La cámara/galería y el almacenamiento se usan únicamente cuando eliges una foto o guardas tu obra en Pictures/PopPet o Downloads/PopPet. Contacto: lazarogomez.daniel@gmail.com.',
      },
    ],
    termsTitle: 'Términos de Uso — PopPet',
    termsSections: [
      {
        heading: 'Licencia y propiedad de tus obras',
        body: 'Conservas todos los derechos sobre los retratos e ilustraciones que crees con PopPet. Las exportaciones gratuitas incluyen marca de agua; PopPet Pro elimina las marcas y desbloquea los 11 estilos y exportaciones HD.',
      },
      {
        heading: 'Compras y reembolsos',
        body: 'PopPet Pro es un pago único gestionado por Google Play o Amazon Appstore bajo sus respectivas políticas de reembolso. Puedes restaurar tus compras en cualquier momento desde el modal Pro.',
      },
    ],
  },
  en: {
    badgeFree: 'Pro',
    badgePro: 'Pro ✓',
    lockedBadge: '🔒 Pro',
    title: 'PopPet Pro',
    subtitle: 'One payment. Yours forever, no subscription.',
    oneTime: 'One-time purchase',
    features: [
      'All 11 art engines unlocked (Echo, Fluid Glass, Fluted, Ink, Tear, Motion Wind, RGB Matrix & more)',
      'All 8 studio color palettes unlocked in Low Poly & full controls',
      'No watermark on the studio canvas or exported files',
      'Ultra HD PNG (3× / 300 DPI), Vector SVG, 9:16 Stories & Multi-Frame PDF',
    ],
    buyCta: 'Unlock Pro',
    buying: 'Opening the store…',
    restoreCta: 'Restore purchases',
    restoring: 'Checking…',
    close: 'Close',
    unlockedToast: 'PopPet Pro unlocked! All 11 engines and HD exports are ready.',
    restoredToast: 'Purchase restored. PopPet Pro is active.',
    pendingToast:
      'Your purchase is pending confirmation in the store. PopPet Pro will unlock automatically once payment completes.',
    purchaseError: 'Could not complete the store purchase. Please try again.',
    restoreNone: 'No active prior purchases found.',
    restoreError: 'Could not verify your purchases with the store.',
    billingUnavailable: 'The app store billing service is not available right now.',
    lockedStyleHint: 'Pro style',
    freePngExport: 'Free Standard PNG (watermarked)',
    exportProHeading: 'Professional exports',
    exportProDesc: 'Unlock all 11 engines, watermark-free Ultra HD PNG, SVG, Stories & Multi-Frame.',
    savedTo: 'Saved to',
    saveError: 'Could not save the file.',
    privacyLink: 'Privacy',
    termsLink: 'Terms',
    back: 'Back',
    privacyTitle: 'Privacy Policy — PopPet',
    privacySections: [
      {
        heading: '100% local processing',
        body: 'PopPet processes all pet portraits locally on your device. We do not upload, store, or transmit your photos to external servers.',
      },
      {
        heading: 'Data we do not collect',
        body: 'Photos from your gallery or camera stay strictly on your device. No account registration, analytics trackers, or third-party advertising SDKs are used.',
      },
      {
        heading: 'In-app purchases',
        body: 'PopPet Pro is a one-time non-consumable purchase processed securely by Google Play or Amazon Appstore. We only store your local unlock state on your device.',
      },
      {
        heading: 'Permissions & contact',
        body: 'Camera/gallery and storage are used solely when you select a photo or save exported artwork to Pictures/PopPet or Downloads/PopPet. Contact: lazarogomez.daniel@gmail.com.',
      },
    ],
    termsTitle: 'Terms of Use — PopPet',
    termsSections: [
      {
        heading: 'License & artwork ownership',
        body: 'You retain full rights to the portraits and artwork you create with PopPet. Free-tier exports include a PopPet watermark; PopPet Pro removes watermarks and unlocks all 11 engines and HD exports.',
      },
      {
        heading: 'Purchases & refunds',
        body: 'PopPet Pro is a one-time purchase handled by Google Play or Amazon Appstore under their respective refund policies. You can restore previous purchases at any time from the Pro modal.',
      },
    ],
  },
  fr: {
    badgeFree: 'Pro',
    badgePro: 'Pro ✓',
    lockedBadge: '🔒 Pro',
    title: 'PopPet Pro',
    subtitle: 'Un seul paiement. À vous pour toujours, sans abonnement.',
    oneTime: 'Achat unique',
    features: [
      'Les 11 moteurs artistiques débloqués (Écho, Fluide, Cannelé, Encre, Déchirure, Vent, Matrice RGB…)',
      'Les 8 palettes couleur professionnelles en Low Poly débloquées',
      'Aucun filigrane sur le canevas ni sur vos fichiers exportés',
      'PNG Ultra HD (3× / 300 DPI), SVG vectoriel, Stories 9:16 et Multicadre PDF',
    ],
    buyCta: 'Débloquer Pro',
    buying: 'Ouverture de la boutique…',
    restoreCta: 'Restaurer les achats',
    restoring: 'Vérification…',
    close: 'Fermer',
    unlockedToast: 'PopPet Pro activé ! Tous les styles et exports HD sont prêts.',
    restoredToast: 'Achat restauré. PopPet Pro est actif.',
    pendingToast:
      'Votre achat est en attente de confirmation dans la boutique. PopPet Pro sera activé automatiquement dès la fin du paiement.',
    purchaseError: "Impossible de finaliser l'achat. Veuillez réessayer.",
    restoreNone: 'Aucun achat antérieur actif trouvé.',
    restoreError: 'Impossible de vérifier vos achats auprès de la boutique.',
    billingUnavailable: "Le service d'achat de la boutique n'est pas disponible pour le moment.",
    lockedStyleHint: 'Style Pro',
    freePngExport: 'PNG Standard Gratuit (filigrane)',
    exportProHeading: 'Exports professionnels',
    exportProDesc: 'Débloquez les 11 moteurs, PNG Ultra HD, SVG, Stories et Multicadre sans filigrane.',
    savedTo: 'Enregistré dans',
    saveError: "Impossible d'enregistrer le fichier.",
    privacyLink: 'Confidentialité',
    termsLink: 'Conditions',
    back: 'Retour',
    privacyTitle: 'Politique de confidentialité — PopPet',
    privacySections: [
      {
        heading: 'Traitement 100 % local',
        body: 'PopPet traite tous vos portraits directement sur votre appareil. Nous ne téléversons, ne stockons ni ne transmettons jamais vos photos vers des serveurs externes.',
      },
      {
        heading: 'Données non collectées',
        body: 'Les photos de votre galerie ou caméra restent strictement sur votre appareil. Aucune création de compte, aucun traceur analytique ni SDK publicitaire n’est utilisé.',
      },
      {
        heading: 'Achats intégrés',
        body: 'PopPet Pro est un achat unique géré de manière sécurisée par Google Play ou Amazon Appstore. Seul votre statut de déblocage est conservé localement.',
      },
      {
        heading: 'Autorisations et contact',
        body: 'La caméra/galerie et le stockage servent uniquement à importer une photo ou enregistrer vos œuvres dans Pictures/PopPet ou Downloads/PopPet. Contact : lazarogomez.daniel@gmail.com.',
      },
    ],
    termsTitle: "Conditions d'utilisation — PopPet",
    termsSections: [
      {
        heading: 'Licence et propriété des œuvres',
        body: 'Vous conservez tous les droits sur les portraits et œuvres créés avec PopPet. Les exports gratuits incluent un filigrane ; PopPet Pro supprime les filigranes et débloque les 11 moteurs et exports HD.',
      },
      {
        heading: 'Achats et remboursements',
        body: 'PopPet Pro est un achat unique géré par Google Play ou Amazon Appstore selon leurs politiques de remboursement respectives. Vous pouvez restaurer vos achats à tout moment depuis la fenêtre Pro.',
      },
    ],
  },
};
