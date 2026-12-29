import { ActionError } from '../../workflow';
import { optionalText, requiredText } from './inputs';

describe('shared inputs', () => {
  it('trims a required string', () => {
    expect(requiredText('  hello  ', 'name')).toBe('hello');
  });

  it.each([undefined, null, '', '   ', 0, false, {}, []])(
    'rejects %p as a missing required string',
    (value) => {
      expect(() => requiredText(value, 'name')).toThrow(ActionError);
      expect(() => requiredText(value, 'name')).toThrow(
        expect.objectContaining({ message: 'Missing name', kind: 'fatal' }),
      );
    },
  );

  it('does not treat a numeric string as missing', () => {
    expect(requiredText('0', 'count')).toBe('0');
  });

  it('treats blank optional text as absent', () => {
    expect(optionalText('  value  ')).toBe('value');
    expect(optionalText('   ')).toBeUndefined();
    expect(optionalText('')).toBeUndefined();
  });

  it.each([undefined, null, 1, false, {}, []])(
    'ignores non-string optional text %p',
    (value) => {
      expect(optionalText(value)).toBeUndefined();
    },
  );
});
