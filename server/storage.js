// Keeps the main list as one file in Google Cloud Storage. The version number stops two people overwriting each other.
export function bucketStorage(bucket, file = 'main-list.json') {
  const url = `https://storage.googleapis.com/${bucket}/${file}`;
  let token = { value: '', until: 0 };
  async function auth() {
    if (Date.now() > token.until) {
      const res = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' } });
      if (!res.ok) throw new Error(`token ${res.status}`);
      const data = await res.json();
      token = { value: data.access_token, until: Date.now() + (data.expires_in - 120) * 1000 };
    }
    return { authorization: `Bearer ${token.value}` };
  }
  return {
    async read() {
      const res = await fetch(url, { headers: await auth() });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`storage read ${res.status}`);
      return { text: await res.text(), version: res.headers.get('x-goog-generation') };
    },
    // Returns the new version, or null when the file changed since `version` was read.
    async write(text, version) {
      const res = await fetch(url, { method: 'PUT', body: text, headers: { ...await auth(), 'content-type': 'application/json', 'x-goog-if-generation-match': version } });
      if (res.status === 412) return null;
      if (!res.ok) throw new Error(`storage write ${res.status}`);
      return res.headers.get('x-goog-generation');
    }
  };
}
