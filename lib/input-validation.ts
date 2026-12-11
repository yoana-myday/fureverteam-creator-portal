const supportedEnglishCharactersPattern = /^[\x20-\x7e]*$/;

export function usesSupportedEnglishCharacters(value: string): boolean {
  return supportedEnglishCharactersPattern.test(value);
}
