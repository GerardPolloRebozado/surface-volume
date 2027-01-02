import {
  SERVER_LOCALES,
  SERVER_MESSAGE_KEYS,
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
