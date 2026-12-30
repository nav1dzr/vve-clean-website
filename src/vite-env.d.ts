/// <reference types="vite/client" />

declare module 'virtual:eot-gallery' {
  const images: string[];
  export default images;
}

declare module 'virtual:eot-thumbnails' {
  const thumbnails: Readonly<Record<string, string | undefined>>;
  export default thumbnails;
}
