// Photos of places, one file each: photos/rome/colosseum.webp, and colosseum-s.webp for lists.

/** The address of a photo, or nothing when the place has none. */
export const photoNow = (dest, place, small) => (place.img ? `photos/${dest}/${place.id}${small ? '-s' : ''}.webp` : '');

export const photoOf = async (dest, place, small) => photoNow(dest, place, small);

/** The large photo as a file, for pages that are saved. */
export async function photoFile(dest, place) {
  const r = await fetch(photoNow(dest, place, false));
  return r.ok ? r.blob() : null;
}

/** The browser itself waits with pictures that are far from the screen. */
export const whenNear = (_el, fn) => { fn(); return () => {}; };
