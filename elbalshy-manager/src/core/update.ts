import Constants from 'expo-constants';

const RELEASES = 'https://api.github.com/repos/elbalshymahmoud9-sketch/Elbalshy/releases?per_page=30';

// رقم النسخة 1.0.N، و N هو رقم البناء على GitHub
export async function newerApk(): Promise<string | null> {
  const current = Number(Constants.expoConfig?.version?.split('.')[2] ?? 0);
  const res = await fetch(RELEASES);
  if (!res.ok) return null;
  let best = current, url: string | null = null;
  for (const release of await res.json()) {
    const found = /^manager-(\d{1,6})$/.exec(release.tag_name);
    if (found && Number(found[1]) > best && release.assets[0]) {
      best = Number(found[1]);
      url = release.assets[0].browser_download_url;
    }
  }
  return url;
}
