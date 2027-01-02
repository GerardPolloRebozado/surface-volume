export type ServerLocale = 'en' | 'fr' | 'ca' | 'es';

export const SERVER_LOCALES: readonly ServerLocale[] = ['en', 'fr', 'ca', 'es'];

type Localized = Record<Exclude<ServerLocale, 'en'>, string>;

const MESSAGES: Record<string, Localized> = {
  'Administrator role required': {
    fr: "Rôle d'administrateur requis",
    ca: "Cal rol d'administrador requerit",
    es: 'Se requiere el rol de administrador',
  },
  'appId is required': {
    fr: 'appId est requis',
    ca: 'appId és obligatori',
    es: 'appId es obligatorio',
  },
  'A reason is required to suspend an account': {
    fr: 'Un motif est requis pour suspendre un compte',
    ca: 'Cal un motiu per suspendre un compte',
    es: 'Se requiere un motivo para suspender una cuenta',
  },
  'client must be web or mobile': {
    fr: 'Le client doit être web ou mobile',
    ca: 'El client ha de ser web o mòbil',
    es: 'El cliente debe ser web o móvil',
  },
  'Connection not found': {
    fr: 'Connexion introuvable',
    ca: 'Connexió no trobada',
    es: 'Conexión no encontrada',
  },
  'Custom connector has no active version': {
    fr: "Le connecteur personnalisé n'a pas de version active",
    ca: 'El connector personalitzat no té cap versió activa',
    es: 'El conector personalizado no tiene ninguna versión activa',
  },
  'Custom connector not found': {
    fr: 'Connecteur personnalisé introuvable',
    ca: 'Connector personalitzat no trobat',
    es: 'Conector personalizado no encontrado',
  },
  'Email address already verified': {
    fr: 'Adresse e-mail déjà vérifiée',
    ca: 'Adreça electrònica ja verificada',
    es: 'Dirección de correo ya verificada',
  },
  'Email already registered': {
    fr: 'E-mail déjà enregistré',
    ca: 'Correu electrònic ja registrat',
    es: 'Correo electrónico ya registrado',
  },
  'Internal server error': {
    fr: 'Erreur interne du serveur',
    ca: 'Error intern del servidor',
    es: 'Error interno del servidor',
  },
  'Issuer must be a valid URL': {
    fr: 'L\'émetteur doit être une URL valide',
    ca: 'L\'emissor ha de ser un URL vàlid',
    es: 'El emisor debe ser una URL válida',
  },
  'Invalid or expired link': {
    fr: 'Lien invalide ou expiré',
    ca: 'Enllaç no vàlid o caducat',
    es: 'Enlace no válido o caducado',
  },
  'Invalid or expired refresh token': {
    fr: 'Jeton de rafraîchissement invalide ou expiré',
    ca: 'Testimoni de renovació no vàlid o caducat',
    es: 'Token de actualización no válido o caducado',
  },
  'Invalid token scope': {
    fr: 'Portée du jeton invalide',
    ca: 'Abast del testimoni no vàlid',
    es: 'Alcance del token no válido',
  },
  'Missing PKCE verifier': {
    fr: 'Vérificateur PKCE manquant',
    ca: 'Verificador PKCE absent',
    es: 'Falta el verificador PKCE',
  },
  'OIDC provider is unavailable': {
    fr: 'Le fournisseur OIDC est indisponible',
    ca: 'El proveïdor OIDC no està disponible',
    es: 'El proveedor OIDC no está disponible',
  },
  'OIDC provider not found': {
    fr: 'Fournisseur OIDC introuvable',
    ca: 'Proveïdor OIDC no trobat',
    es: 'Proveedor OIDC no encontrado',
  },
  'Refresh token missing': {
    fr: 'Jeton de rafraîchissement manquant',
    ca: 'Falta el testimoni de renovació',
    es: 'Falta el token de actualización',
  },
  'Template exportedAt is required': {
    fr: "La date d'exportation du modèle est requise",
    ca: "La data d'exportació de la plantilla és obligatòria",
    es: 'Se requiere la fecha de exportación de la plantilla',
  },
  'Template not found': {
    fr: 'Modèle introuvable',
    ca: 'Plantilla no trobada',
    es: 'Plantilla no encontrada',
  },
  'The workflow trigger is not installed': {
    fr: "Le déclencheur du workflow n'est pas installé",
    ca: 'El disparador del flux de treball no està instal·lat',
    es: 'El disparador del flujo de trabajo no está instalado',
  },
  'This account is already connected': {
    fr: 'Ce compte est déjà connecté',
    ca: 'Aquest compte ja està connectat',
    es: 'Esta cuenta ya está conectada',
  },
  'This action has no preview': {
    fr: "Cette action n'a pas d'aperçu",
    ca: 'Aquesta acció no té vista prèvia',
    es: 'Esta acción no tiene vista previa',
  },
  'Token exchange failed': {
    fr: "Échec de l'échange de jeton",
    ca: "Ha fallat l'intercanvi de testimoni",
    es: 'Ha fallado el intercambio de token',
  },
  'Token has been revoked': {
    fr: 'Le jeton a été révoqué',
    ca: 'El testimoni ha estat revocat',
    es: 'El token ha sido revocado',
  },
  'Unknown app': {
    fr: 'Application inconnue',
    ca: 'Aplicació desconeguda',
    es: 'Aplicación desconocida',
  },
  'Unknown role': {
    fr: 'Rôle inconnu',
    ca: 'Rol desconegut',
    es: 'Rol desconocido',
  },
  'Unknown status': {
    fr: 'Statut inconnu',
    ca: 'Estat desconegut',
    es: 'Estado desconocido',
  },
  'Unsupported template format': {
    fr: 'Format de modèle non pris en charge',
    ca: 'Format de plantilla no admès',
    es: 'Formato de plantilla no compatible',
  },
  'Username already registered': {
    fr: "Nom d'utilisateur déjà enregistré",
    ca: "Nom d'usuari ja registrat",
    es: 'Nombre de usuario ya registrado',
  },
  'User not found': {
    fr: 'Utilisateur introuvable',
    ca: 'Usuari no trobat',
    es: 'Usuario no encontrado',
  },
  'Workflow not found': {
    fr: 'Workflow introuvable',
    ca: 'Flux de treball no trobat',
    es: 'Flujo de trabajo no encontrado',
  },
  'You cannot suspend your own account': {
    fr: 'Vous ne pouvez pas suspendre votre propre compte',
    ca: 'No podeu suspendre el vostre propi compte',
    es: 'No puedes suspender tu propia cuenta',
  },
};


export const SERVER_MESSAGE_PATTERNS: readonly {
  pattern: RegExp;
  messages: Record<Exclude<ServerLocale, 'en'>, string>;
}[] = [
  {
    pattern: /^Unknown app (.+)$/,
    messages: {
      fr: 'Application inconnue : {0}',
      ca: 'Aplicació desconeguda: {0}',
      es: 'Aplicación desconocida: {0}',
    },
  },
  {
    pattern: /^(.+) does not use OAuth$/,
    messages: {
      fr: "{0} n'utilise pas OAuth",
      ca: '{0} no utilitza OAuth',
      es: '{0} no utiliza OAuth',
    },
  },
  {
    pattern: /^(.+) is required$/,
    messages: {
      fr: '{0} est requis',
      ca: '{0} és obligatori',
      es: '{0} es obligatorio',
    },
  },
  {
    pattern: /^(.+) (?:must be|should be) a string$/,
    messages: {
      fr: '{0} doit être une chaîne de caractères',
      ca: '{0} ha de ser una cadena de text',
      es: '{0} debe ser una cadena de texto',
    },
  },
  {
    pattern: /^(.+) (?:must be|should be) an email$/,
    messages: {
      fr: '{0} doit être une adresse e-mail valide',
      ca: '{0} ha de ser una adreça electrònica vàlida',
      es: '{0} debe ser un correo electrónico válido',
    },
  },
  {
    pattern: /^(.+) (?:must be|should be) a number$/,
    messages: {
      fr: '{0} doit être un nombre',
      ca: '{0} ha de ser un nombre',
      es: '{0} debe ser un número',
    },
  },
  {
    pattern: /^(.+) must be an object$/,
    messages: {
      fr: '{0} doit être un objet',
      ca: '{0} ha de ser un objecte',
      es: '{0} debe ser un objeto',
    },
  },
  {
    pattern: /^(.+) should not be empty$/,
    messages: {
      fr: '{0} ne doit pas être vide',
      ca: "{0} no ha d'estar buit",
      es: '{0} no debe estar vacío',
    },
  },
  {
    pattern: /^(.+) must be longer than or equal to (\d+) characters$/,
    messages: {
      fr: '{0} doit contenir au moins {1} caractères',
      ca: '{0} ha de tenir com a mínim {1} caràcters',
      es: '{0} debe tener al menos {1} caracteres',
    },
  },
];

export const SERVER_MESSAGE_KEYS: readonly string[] = Object.keys(MESSAGES);

export function normalizeLocale(value: unknown): ServerLocale | null {
  if (typeof value !== 'string') return null;
  const primary = value.trim().toLowerCase().split(/[-_]/)[0];
  return (SERVER_LOCALES as readonly string[]).includes(primary)
    ? (primary as ServerLocale)
    : null;
}

export function resolveLocale(headers: {
  cookie?: string;
  'accept-language'?: string;
}): ServerLocale {
  const cookieLocale = headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('area.lang='))
    ?.slice('area.lang='.length);
  const fromCookie = normalizeLocale(
    cookieLocale ? decodeURIComponent(cookieLocale) : null,
  );
  if (fromCookie) return fromCookie;

  const acceptLanguage = headers['accept-language'];
  if (acceptLanguage) {
    for (const part of acceptLanguage.split(',')) {
      const locale = normalizeLocale(part.split(';')[0]);
      if (locale) return locale;
    }
  }
  return 'en';
}

export function localizeMessage(
  message: string | string[],
  locale: ServerLocale,
): string | string[] {
  if (locale === 'en') return message;
  const translate = (text: string): string => {
    const exact = MESSAGES[text]?.[locale];
    if (exact) return exact;
    for (const { pattern, messages } of SERVER_MESSAGE_PATTERNS) {
      const match = pattern.exec(text);
      if (match) {
        return messages[locale].replace(/\{(\d+)\}/g, (_, index) =>
          String(match[Number(index) + 1] ?? ''),
        );
      }
    }
    return text;
  };
  return Array.isArray(message) ? message.map(translate) : translate(message);
}
