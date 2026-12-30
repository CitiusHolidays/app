import type { PieceNotes, Saved, SavedMap } from './saved-map';

/** The web preview has no map, so nothing of it is kept. */
export const savedMap = (): SavedMap | null => null;

export const lastMap = (): SavedMap | null => null;

export const savedPiece = (): string | null => null;

export function choosePiece() {}

export const pieceNotes = (): PieceNotes => ({ broken: [], rest: 0, unread: [] });

export function notePiece() {}

export const savePiece = async (): Promise<Saved> => 'failed';

export function onWipe() {}

export function deleteSavedMaps() {}

export function finishWipe() {}

export const wipeDue = () => 0;
