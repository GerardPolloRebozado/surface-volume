import {
  SERVER_LOCALES,
  SERVER_MESSAGE_KEYS,
  SERVER_MESSAGE_PATTERNS,
  localizeMessage,
  normalizeLocale,
  resolveLocale,
} from './server-messages';

describe('server messages', () => {
  it('catalogs every message in all four locales through the key list', () => {
    expect(SERVER_MESSAGE_KEYS.length).toBeGreaterThan(20);
    for (const locale of SERVER_LOCALES) {
      for (const key of SERVER_MESSAGE_KEYS) {
        const localized = localizeMessage(key, locale);
        expect(typeof localized).toBe('string');
        expect(localized).not.toBe('');
        if (locale !== 'en') expect(localized).not.toBe(key);
      }
    }
  });

  it('leaves unknown messages untouched', () => {
    expect(localizeMessage('Something brand new', 'fr')).toBe(
      'Something brand new',
    );
    expect(localizeMessage(['Workflow not found', '???'], 'es')).toEqual([
      'Flujo de trabajo no encontrado',
      '???',
    ]);
  });

  it('localizes templated messages through patterns with substitution', () => {
    expect(localizeMessage('Unknown app my-app', 'fr')).toBe(
      'Application inconnue : my-app',
    );
    expect(localizeMessage('Slack does not use OAuth', 'ca')).toBe(
      'Slack no utilitza OAuth',
    );
    expect(localizeMessage('email is required', 'es')).toBe(
      'email es obligatorio',
    );
    expect(localizeMessage('name must be a string', 'fr')).toBe(
      'name doit être une chaîne de caractères',
    );
    expect(localizeMessage('definition must be an object', 'ca')).toBe(
      'definition ha de ser un objecte',
    );
    expect(localizeMessage('password should not be empty', 'es')).toBe(
      'password no debe estar vacío',
    );
    expect(localizeMessage(['email should be an email'], 'fr')).toEqual([
      'email doit être une adresse e-mail valide',
    ]);
    expect(
      localizeMessage(
        'password must be longer than or equal to 8 characters',
        'es',
      ),
    ).toBe('password debe tener al menos 8 caracteres');
  });

  it('has a translation in every locale for every pattern', () => {
    expect(SERVER_MESSAGE_PATTERNS.length).toBeGreaterThan(0);
    for (const { messages } of SERVER_MESSAGE_PATTERNS) {
      for (const locale of SERVER_LOCALES) {
        if (locale === 'en') continue;
        expect(messages[locale]).toContain('{0}');
      }
    }
  });

  it('localizes the issuer validation message', () => {
    expect(localizeMessage('Issuer must be a valid URL', 'ca')).toBe(
      "L'emissor ha de ser un URL vàlid",
    );
  });

  it('normalizes locale tags and rejects unsupported ones', () => {
    expect(normalizeLocale('fr-CA')).toBe('fr');
    expect(normalizeLocale('ES_es')).toBe('es');
    expect(normalizeLocale('de-DE')).toBeNull();
    expect(normalizeLocale(null)).toBeNull();
    expect(normalizeLocale(42)).toBeNull();
  });

  it('prefers the area.lang cookie over Accept-Language', () => {
    expect(
      resolveLocale({
        cookie: 'other=1; area.lang=ca',
        'accept-language': 'fr-FR',
      }),
    ).toBe('ca');
    expect(resolveLocale({ 'accept-language': 'es-ES, en' })).toBe('es');
    expect(resolveLocale({ 'accept-language': 'de-DE' })).toBe('en');
    expect(resolveLocale({})).toBe('en');
  });
});
