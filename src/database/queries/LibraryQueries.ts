import { LibraryNovelInfo, NovelInfo } from '../types';
import { getAllSync } from '../utils/helpers';

export const getLibraryNovelsFromDb = (
  sortOrder?: string,
  filter?: string,
  searchText?: string,
  downloadedOnlyMode?: boolean,
  excludeLocalNovels?: boolean,
): NovelInfo[] => {
  let query = `
    SELECT 
      n.*,
      GROUP_CONCAT(nc.categoryId) AS categoryIds
    FROM Novel n
    LEFT JOIN NovelCategory nc ON n.id = nc.novelId
    WHERE n.inLibrary = 1
  `;
  const params: any[] = [];

  if (excludeLocalNovels) {
    query += ' AND n.isLocal = 0';
  }

  if (filter) {
    query += ` AND ${filter}`;
  }

  if (downloadedOnlyMode) {
    query += ` AND (n.chaptersDownloaded = 1 OR n.isLocal = 1)`;
  }

  if (searchText) {
    query += ' AND n.name LIKE ?';
    params.push(`%${searchText}%`);
  }

  query += ' GROUP BY n.id';

  if (sortOrder) {
    query += ` ORDER BY ${sortOrder}`;
  }

  const results = getAllSync<any>([query, params]);

  // Parse categoryIds from comma-separated string to array
  return results.map((novel: any) => ({
    ...novel,
    categoryIds: novel.categoryIds
      ? novel.categoryIds.split(',').map((id: string) => parseInt(id, 10))
      : [],
  }));
};

const getNovelOfCategoryQuery =
  'SELECT DISTINCT novelId FROM NovelCategory WHERE 1 = 1';
const getNovelsFromIDListQuery = 'SELECT * FROM Novel WHERE inLibrary = 1 ';

export const getLibraryWithCategory = (
  categoryId?: number | null,
  onlyUpdateOngoingNovels?: boolean,
  excludeLocalNovels?: boolean,
): LibraryNovelInfo[] => {
  let categoryQuery = getNovelOfCategoryQuery;

  if (categoryId) {
    categoryQuery += ` AND categoryId = ${categoryId}`;
  }

  const idRows = getAllSync<{ novelId: number }>([categoryQuery, []]);

  if (!idRows || idRows.length === 0) return [];

  const novelIds = idRows.map(r => r.novelId).join(',');

  let novelQuery = getNovelsFromIDListQuery;

  novelQuery += ` AND id IN (${novelIds})`;

  if (excludeLocalNovels) {
    novelQuery += ' AND isLocal = 0';
  }

  if (onlyUpdateOngoingNovels) {
    novelQuery += " AND status = 'Ongoing'";
  }

  const res = getAllSync<LibraryNovelInfo>([novelQuery, []]);

  return res;
};
