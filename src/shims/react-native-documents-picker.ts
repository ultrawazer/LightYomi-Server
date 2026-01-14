export const types = { zip: 'application/zip' };

export const pick = async (options?: any) => {
    return [{ uri: 'file:///tmp/mock-backup.zip', name: 'mock-backup.zip' }];
};

export const saveDocuments = async (options?: any) => {
    return {};
};

export const keepLocalCopy = async (options?: any) => {
    return [{ status: 'success', localUri: 'file:///tmp/mock-backup.zip', copyError: undefined }];
};
