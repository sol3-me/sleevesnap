import { Link } from '@tanstack/react-router';
import React from 'react';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { pressingDetails } from '../../lib/shelf/pressings';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';

const QUIET = 'btn btn-quiet px-4 max-md:flex-1';
const MAIN = 'btn btn-main px-4 max-md:flex-1';

interface ShelfPanelProps {
  /** The one on the player. */
  playing?: Album;
  /** The one pulled out of the shelf, while browsing. */
  picked?: Album;
  /** The one whose sleeve is open. */
  held?: Album;
  /** There's something to swap the playing record for. */
  hasOthers: boolean;
  onBrowse: () => void;
  onBackToPlayer: () => void;
  onPlay: (album: Album) => void;
  onPutBack: () => void;
  onLookInside: (album: Album) => void;
  onCloseSleeve: () => void;
  onEdit: (album: Album) => void;
}

/** Says which record you're with and what you can do with it. Only ever about one record at a time. */
export const ShelfPanel: React.FC<ShelfPanelProps> = (props: ShelfPanelProps) => {
  const { playing, picked, held } = props;
  const album = held ?? picked ?? playing;
  const isPlaying = album !== undefined && album.id === playing?.id;

  if (!album) {
    return (
      <Layout title="The player is empty" detail="Pick a record off the shelf to put on.">
        <button type="button" className={MAIN} onClick={props.onBrowse}>
          Choose a record
        </button>
      </Layout>
    );
  }

  const putOnOrBack = isPlaying ? (
    <button type="button" className={QUIET} onClick={props.onPutBack}>
      <Icons.PutBack /> Put it back
    </button>
  ) : (
    <button type="button" className={MAIN} onClick={() => props.onPlay(album)}>
      <Icons.Turntable /> Put it on
    </button>
  );
  const edit = (
    <button type="button" className={QUIET} onClick={() => props.onEdit(album)}>
      <Icons.Pencil /> Edit
    </button>
  );
  const albumPage = (
    <Link to="/albums/$albumId" params={{ albumId: album.id }} className={QUIET}>
      Album page
    </Link>
  );
  const about = {
    title: album.title,
    detail: [album.artist, pressingDetails(album.cover)].filter(Boolean).join(' · '),
    above: isPlaying ? 'Now playing' : undefined,
    cover: isPlaying && !held ? album : undefined,
  };

  if (held) {
    return (
      <Layout {...about}>
        {edit}
        {albumPage}
        {putOnOrBack}
        <button type="button" className={isPlaying ? MAIN : QUIET} onClick={props.onCloseSleeve}>
          Close the sleeve
        </button>
      </Layout>
    );
  }

  const lookInside = (
    <button type="button" className={QUIET} onClick={() => props.onLookInside(album)}>
      Look inside
    </button>
  );
  if (isPlaying) {
    return (
      <Layout {...about}>
        {edit}
        {albumPage}
        {lookInside}
        {putOnOrBack}
        {props.hasOthers && (
          <button type="button" className={MAIN} onClick={props.onBrowse}>
            Choose another
          </button>
        )}
      </Layout>
    );
  }
  return (
    <>
      <Layout {...about}>
        {albumPage}
        {lookInside}
        {putOnOrBack}
      </Layout>
      {playing && (
        <button
          type="button"
          onClick={props.onBackToPlayer}
          className="-ml-1 mt-3 flex min-h-11 w-full min-w-0 items-center gap-3 rounded-full p-1 pr-4 text-left text-sm text-gray-400 hover:bg-white/5"
        >
          <AlbumCover urls={albumCoverUrls(playing)} className="h-9 w-9" />
          <span className="min-w-0 flex-1 truncate">
            Now playing: <b className="font-semibold text-white">{playing.title}</b>
          </span>
          <span className="shrink-0 font-semibold text-white">Back to it</span>
        </button>
      )}
    </>
  );
};

interface LayoutProps {
  above?: string;
  title: string;
  detail: string;
  cover?: Album;
  children?: any;
}

function Layout({ above, title, detail, cover, children }: LayoutProps) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4 md:basis-64">
        {cover && <AlbumCover urls={albumCoverUrls(cover)} className="h-16 w-16" />}
        <div aria-live="polite" className="min-w-0">
          {above && <p className="text-sm text-gray-400">{above}</p>}
          <p className="truncate text-xl font-bold leading-snug text-white">{title}</p>
          <p className="truncate text-sm text-gray-400">{detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:flex-nowrap">{children}</div>
    </div>
  );
}
