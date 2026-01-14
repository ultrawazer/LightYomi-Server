import fs from 'fs-extra';
import AdmZip from 'adm-zip';
// @ts-ignore
import NativeFile from '../shims/NativeFile';

export const unzip = async (source: string, target: string) => {
    const zip = new AdmZip(source);
    zip.extractAllTo(target, true);
    return Promise.resolve();
};

export const zip = async (source: string, target: string) => {
    const zip = new AdmZip();
    zip.addLocalFolder(source);
    zip.writeZip(target);
    return Promise.resolve();
};

export const remoteZip = async (source: string, url: string, headers: any) => {
    const zip = new AdmZip();
    zip.addLocalFolder(source);
    const buffer = zip.toBuffer();
    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: buffer as any,
    });
    return response.text();
};

export const remoteUnzip = async (target: string, url: string, headers: any) => {
    const tempZip = target + '.temp.zip';
    await NativeFile.downloadFile(url, tempZip, 'GET', headers);
    await unzip(tempZip, target);
    NativeFile.unlink(tempZip);
    return Promise.resolve();
};

export default { unzip, zip, remoteZip, remoteUnzip };
