import { useEffect } from 'react';

/** Keep browser and share previews aligned when navigating without a reload. */
export function usePageMeta(title: string, description: string) {
  useEffect(() => {
    document.title = title;
    const set = (attr: string, key: string, value: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = value;
    };
    set('name', 'description', description);
    set('property', 'og:title', title);
    set('property', 'og:description', description);
    set('name', 'twitter:title', title);
    set('name', 'twitter:description', description);
    set('name', 'robots', 'noindex');
  }, [title, description]);
}
