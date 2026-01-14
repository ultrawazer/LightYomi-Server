export interface ReaderTheme {
    backgroundColor: string;
    textColor: string;
}

export const APP_SETTINGS = 'APP_SETTINGS';

export interface AppSettings {
    downloadNewChapters?: boolean;
    refreshNovelMetadata?: boolean;
    onlyUpdateOngoingNovels?: boolean;
}

export const useSettings = () => {
    return {};
};
