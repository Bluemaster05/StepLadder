/**
 * Reads the attributes of the custom blocks. Stored documents can come from students and older
 * versions, so nothing about their attributes is trusted: malformed values fall back to a default.
 */

type Attrs = Record<string, unknown>;

/** One file in a codeTabs block. */
export interface CodeTab {
  label: string;
  /** A Shiki language id, or 'text' for no colors */
  language: string;
  code: string;
}

/** One image in an imageCarousel block. */
export interface CarouselImage {
  src: string;
  alt: string;
}

export type ImageAlign = 'left' | 'center';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stringAttr(attrs: Attrs, name: string): string {
  const value = attrs[name];
  return typeof value === 'string' ? value : '';
}

export function codeTabsOf(attrs: Attrs): CodeTab[] {
  if (!Array.isArray(attrs.tabs)) return [];
  return attrs.tabs.filter(isRecord).map((tab) => ({
    label: stringAttr(tab, 'label'),
    language: stringAttr(tab, 'language') || 'text',
    code: stringAttr(tab, 'code'),
  }));
}

/** The images of a carousel, without entries that can't be shown. */
export function carouselImagesOf(attrs: Attrs): CarouselImage[] {
  if (!Array.isArray(attrs.images)) return [];
  return attrs.images
    .filter(isRecord)
    .map((image) => ({ src: stringAttr(image, 'src'), alt: stringAttr(image, 'alt') }))
    .filter((image) => isImageSrc(image.src));
}

/** On unless turned off. */
export function carouselShowsCaptions(attrs: Attrs): boolean {
  return attrs.showCaptions !== false;
}

export function imageAlign(attrs: Attrs): ImageAlign {
  return attrs.align === 'center' ? 'center' : 'left';
}

/** Off for images saved before captions existed. */
export function imageShowsCaption(attrs: Attrs): boolean {
  return attrs.showCaption === true;
}

/** On for images saved before the option existed, which have always had a border. */
export function imageHasBorder(attrs: Attrs): boolean {
  return attrs.border !== false;
}

const WEB_URL = /^https?:\/\/\S+$/i;

/** Uploaded images are stored in the document as data: URLs. */
export function isImageSrc(src: string): boolean {
  return WEB_URL.test(src) || /^data:image\//i.test(src);
}

export function isVideoSrc(src: string): boolean {
  return WEB_URL.test(src);
}

/** Reads a JSON list kept in a data attribute, so copying a block between editors keeps it. */
export function listFromAttribute(element: HTMLElement, name: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(element.getAttribute(name) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
