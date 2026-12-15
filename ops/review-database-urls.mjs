import { pathToFileURL } from 'node:url';

const REVIEW_DATABASE = /^(review|demo)_[0-9a-f]{32}$/;
const WRITABLE_SESSION = 'options=-c%20default_transaction_read_only%3Doff';

export function reviewDatabaseUrls(adminUrl, names) {
  return names
    .map((name) => name.trim())
    .filter((name) => REVIEW_DATABASE.test(name))
    .map((name) => {
      const url = new URL(adminUrl);

      url.pathname = '/' + name;
      url.search = url.search ? url.search + '&' + WRITABLE_SESSION : '?' + WRITABLE_SESSION;

      return url.toString();
    });
}

async function readStdin() {
  let text = '';

  for await (const chunk of process.stdin) {
    text += chunk;
  }

  return text;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const adminUrl = process.env.DATABASE_ADMIN_URL;

  if (!adminUrl) {
    throw new Error('Set DATABASE_ADMIN_URL to migrate review databases');
  }

  const urls = reviewDatabaseUrls(adminUrl, (await readStdin()).split('\n'));

  process.stdout.write(urls.join('\n') + (urls.length > 0 ? '\n' : ''));
}
