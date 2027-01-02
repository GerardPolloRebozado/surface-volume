import { apps } from '../apps/index';
import { toAppCatalogueDto } from '../apps/apps.catalogue';
import {
  CATALOGUE_MESSAGES,
  catalogueDisplayStrings,
  isCatalogueDataValue,
  localizeCatalogueDto,
  localizeCatalogueString,
} from './catalogue-messages';
import { SERVER_LOCALES } from './server-messages';

describe('catalogue messages', () => {
  const dtos = apps.map(toAppCatalogueDto);
  const authored = new Set(
    dtos.flatMap((dto) =>
      catalogueDisplayStrings(dto).filter((s) => !isCatalogueDataValue(s)),
    ),
  );

  it('covers every authored catalogue string in all three other locales', () => {
    const missing = [...authored].filter(
      (s) =>
        !CATALOGUE_MESSAGES[s] ||
        SERVER_LOCALES.filter((l) => l !== 'en').some(
          (l) => !CATALOGUE_MESSAGES[s][l]?.trim(),
        ),
    );
    expect(missing).toEqual([]);
    expect(authored.size).toBeGreaterThan(300);
  });

  it('has no stale entries absent from the built-in catalogue', () => {
    const stale = Object.keys(CATALOGUE_MESSAGES).filter(
      (s) => !authored.has(s),
    );
    expect(stale).toEqual([]);
  });

  it('serves timezone choice labels unchanged as data values', () => {
    expect(isCatalogueDataValue('Europe/Paris')).toBe(true);
    expect(isCatalogueDataValue('America/Argentina/La_Rioja')).toBe(true);
    expect(localizeCatalogueString('Europe/Paris', 'fr')).toBe('Europe/Paris');
  });

  it('localizes app, action and field strings per locale', () => {
    const slack = dtos.find((d) => d.id === 'slack');
    expect(slack).toBeDefined();
    const fr = localizeCatalogueDto(slack!, 'fr');
    const channelMessage = Object.values(fr.actions).find((n) =>
      n.toLowerCase().includes('canal'),
    );
    expect(channelMessage).toBeDefined();
    const fields = Object.values(fr.actionFields).flat();
    expect(fields.some((f) => f.label.toLowerCase().includes('canal'))).toBe(
      true,
    );
    expect(localizeCatalogueString('Timer', 'ca')).toBe('Temporitzador');
    expect(localizeCatalogueString('Timer', 'es')).toBe('Temporizador');
  });

  it('returns the DTO untouched for English', () => {
    const dto = dtos[0];
    expect(localizeCatalogueDto(dto, 'en')).toBe(dto);
  });
});
