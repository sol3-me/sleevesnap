import { Link, useNavigate } from '@tanstack/react-router';
import React, { ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { AlbumCover } from '../components/AlbumCover';
import { AlbumPicker } from '../components/AlbumPicker';
import { useCaptureUploads } from '../contexts/CaptureUploadContext';
import {
  useAddCapturesMutation,
  useCapturesQuery,
  useDiscardCaptureMutation,
  useUpdateCaptureMutation,
} from '../hooks/useCaptures';
import { useCollectionQuery } from '../hooks/useCollection';
import { addedMessage, groupTray } from '../lib/captureTray';
import { scanLimitMessage } from '../lib/scanLimitMessage';
import { CaptureAction } from '../services/captureService';
import { CaptureItem } from '../types';

const primaryButton =
  'rounded-full bg-gradient-to-br from-vinyl-accent to-red-500 px-5 py-2.5 text-sm font-semibold text-white transition-all active:scale-95 disabled:opacity-50';
const smallButton =
  'rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-gray-200 hover:bg-white/10 transition-colors disabled:opacity-50';

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          {hint && <p className="text-xs text-gray-400">{hint}</p>}
        </div>
        {action}
      </div>
      {children && <ul className="space-y-2">{children}</ul>}
    </section>
  );
}

const Row: React.FC<{ item: CaptureItem; children: ReactNode }> = ({ item, children }) => (
  <li className="flex gap-3 rounded-2xl border border-white/5 bg-vinyl-900 p-3">
    <AlbumCover src={item.photoUrl} alt="Your photo" className="w-16 h-16 md:w-20 md:h-20" />
    <div className="min-w-0 flex-1">{children}</div>
  </li>
);

export function ReviewView() {
  const navigate = useNavigate();
  const { data: tray, isPending, isError, refetch } = useCapturesQuery();
  const { data: collection } = useCollectionQuery();
  const { state: uploads } = useCaptureUploads();
  const update = useUpdateCaptureMutation();
  const discard = useDiscardCaptureMutation();
  const add = useAddCapturesMutation();
  // Remembering what's unticked means newly identified albums start ticked.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [openPicker, setOpenPicker] = useState<string | null>(null);

  const showError = (err: Error) => toast.error(err.message);
  const change = (item: CaptureItem, action: CaptureAction) =>
    update.mutate({ id: item.id, change: action }, { onSuccess: () => setOpenPicker(null), onError: showError });
  const remove = (item: CaptureItem) => discard.mutate(item.id, { onError: showError });
  const addAll = (items: CaptureItem[]) =>
    add.mutate(items.map((item) => item.id), { onSuccess: (result) => toast.success(addedMessage(result)), onError: showError });
  const isBusy = (item: CaptureItem) =>
    (update.isPending && update.variables.id === item.id) || (discard.isPending && discard.variables === item.id);

  const toggle = (id: string) =>
    setUnticked((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  if (isPending) return <p className="p-8 text-sm text-gray-400">Loading your photos…</p>;
  if (isError && !tray) {
    return (
      <div className="p-8 text-sm text-gray-300">
        <p className="mb-3">Couldn't load your photos.</p>
        <button type="button" className={smallButton} onClick={() => void refetch()}>Try again</button>
      </div>
    );
  }

  const { ready, alreadyOwned, needsChoice, maybeOwned, notRecognised, failed, waiting, working } = groupTray(tray.items, collection);
  const ticked = ready.filter((item) => !unticked.has(item.id));
  const processing = working.length + uploads.uploading;

  const picker = (item: CaptureItem, startWithSearch: boolean) => (
    <AlbumPicker
      groups={item.matchedGroups}
      guesses={item.guesses}
      startWithSearch={startWithSearch}
      disabled={isBusy(item)}
      onChoose={(group) => change(item, { action: 'choose', group })}
    />
  );
  const discardButton = (item: CaptureItem) => (
    <button type="button" className={smallButton} disabled={isBusy(item)} onClick={() => remove(item)}>Discard</button>
  );
  const searchButton = (item: CaptureItem) => (
    <button
      type="button"
      className={smallButton}
      aria-expanded={openPicker === item.id}
      onClick={() => setOpenPicker(openPicker === item.id ? null : item.id)}
    >
      {openPicker === item.id ? 'Close' : 'Search'}
    </button>
  );

  return (
    <div className="mx-auto max-w-2xl p-4 pb-32 md:p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white">Review</h1>
        <Link to="/scan" search={{ mode: 'many' }} className={smallButton}>Add more</Link>
      </div>

      {processing > 0 && (
        <p aria-live="polite" className="mb-6 rounded-xl bg-white/5 px-4 py-3 text-sm text-gray-300">
          Identifying {processing} {processing === 1 ? 'photo' : 'photos'}…{' '}
          {uploads.uploading > 0 ? 'Keep this page open while photos upload.' : 'You can leave this page.'}
        </p>
      )}

      {tray.items.length === 0 && processing === 0 && (
        <div className="py-16 text-center">
          <p className="mb-4 text-sm text-gray-400">Nothing to review.</p>
          <Link to="/scan" search={{ mode: 'many' }} className={primaryButton}>Photograph some records</Link>
        </div>
      )}

      {ready.length > 0 && (
        <Section
          title={`${ready.length} ready`}
          hint="Untick anything that's wrong, or change it."
          action={
            <button
              type="button"
              className={primaryButton}
              disabled={ticked.length === 0 || add.isPending}
              onClick={() => addAll(ticked)}
            >
              {add.isPending ? 'Adding…' : ticked.length === ready.length ? `Add all ${ready.length}` : `Add ${ticked.length}`}
            </button>
          }
        >
          {ready.map((item) => (
            <Row key={item.id} item={item}>
              <div className="flex items-center gap-3">
                <AlbumCover src={item.chosenGroup?.thumbnailUrl} alt="Official cover" className="w-16 h-16 md:w-20 md:h-20" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white line-clamp-2">{item.chosenGroup?.title}</p>
                  <p className="truncate text-xs text-gray-400">{item.chosenGroup?.artist}</p>
                  <p className="text-xs text-gray-500">{item.chosenGroup?.firstReleaseDate?.slice(0, 4)}</p>
                  <button
                    type="button"
                    className="mt-1 text-xs text-gray-400 underline underline-offset-2 hover:text-white"
                    onClick={() => setOpenPicker(openPicker === item.id ? null : item.id)}
                  >
                    {openPicker === item.id ? 'Close' : 'Change'}
                  </button>
                </div>
                <input
                  type="checkbox"
                  checked={!unticked.has(item.id)}
                  onChange={() => toggle(item.id)}
                  aria-label={`Add ${item.chosenGroup?.title}`}
                  className="h-6 w-6 shrink-0 accent-vinyl-accent"
                />
              </div>
              {openPicker === item.id && (
                <>
                  {picker(item, false)}
                  <div className="mt-2">{discardButton(item)}</div>
                </>
              )}
            </Row>
          ))}
        </Section>
      )}

      {needsChoice.length > 0 && (
        <Section title={`${needsChoice.length} ${needsChoice.length === 1 ? 'needs' : 'need'} a choice`} hint="Tap the right album.">
          {needsChoice.map((item) => (
            <Row key={item.id} item={item}>
              {discardButton(item)}
              {picker(item, false)}
            </Row>
          ))}
        </Section>
      )}

      {maybeOwned.length > 0 && (
        <Section title={`${maybeOwned.length} may be yours already`} hint="These look like records in your collection.">
          {maybeOwned.map(({ item, record }) => (
            <Row key={item.id} item={item}>
              <div className="mb-3 flex items-center gap-3">
                <AlbumCover src={record?.coverUrl} fallbackSrc={record?.thumbnailUrl} alt="In your collection" className="w-16 h-16 md:w-20 md:h-20" />
                <p className="min-w-0 text-sm text-gray-200">
                  {record ? `${record.title} by ${record.artist}` : 'A record no longer in your collection'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {record && (
                  <button type="button" className={smallButton} disabled={isBusy(item)} onClick={() => remove(item)}>Same album</button>
                )}
                <button
                  type="button"
                  className={smallButton}
                  disabled={isBusy(item)}
                  onClick={() => change(item, { action: 'not_this_one' })}
                >
                  Not this one
                </button>
              </div>
            </Row>
          ))}
        </Section>
      )}

      {notRecognised.length > 0 && (
        <Section title={`${notRecognised.length} not recognised`}>
          {notRecognised.map((item) => (
            <Row key={item.id} item={item}>
              <p className="mb-2 text-xs text-gray-400">
                {item.error === 'not_a_sleeve' ? "This doesn't look like a record sleeve." : 'No matching album found.'}
              </p>
              <div className="flex flex-wrap gap-2">
                {searchButton(item)}
                <button
                  type="button"
                  className={smallButton}
                  disabled={isBusy(item)}
                  onClick={() =>
                    discard.mutate(item.id, {
                      onSuccess: () => void navigate({ to: '/scan', search: { mode: 'many' } }),
                      onError: showError,
                    })
                  }
                >
                  Retake
                </button>
                {discardButton(item)}
              </div>
              {openPicker === item.id && picker(item, true)}
            </Row>
          ))}
        </Section>
      )}

      {failed.length > 0 && (
        <Section title={`${failed.length} couldn't be checked`} hint="Something went wrong on our side. Your photos are safe.">
          {failed.map((item) => (
            <Row key={item.id} item={item}>
              <p className="mb-2 text-xs text-gray-400">
                {item.error === 'ai_unavailable'
                  ? "The AI couldn't be reached. This didn't use up a scan."
                  : item.error === 'lookup_failed'
                    ? "MusicBrainz couldn't be reached. Trying again won't use another scan."
                    : "This photo couldn't be processed."}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={smallButton} disabled={isBusy(item)} onClick={() => change(item, { action: 'retry' })}>
                  Try again
                </button>
                {searchButton(item)}
                {discardButton(item)}
              </div>
              {openPicker === item.id && picker(item, true)}
            </Row>
          ))}
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title={`${waiting.length} waiting for scans`} hint={`Your photos are safe. ${scanLimitMessage(new Date())}`}>
          {waiting.map((item) => (
            <Row key={item.id} item={item}>
              <div className="flex flex-wrap gap-2">
                {searchButton(item)}
                {discardButton(item)}
              </div>
              {openPicker === item.id && picker(item, true)}
            </Row>
          ))}
        </Section>
      )}

      {alreadyOwned.length > 0 && (
        <Section
          title={`${alreadyOwned.length} already in your collection`}
          action={
            <button type="button" className={smallButton} disabled={add.isPending} onClick={() => addAll(alreadyOwned)}>
              Clear these
            </button>
          }
        >
          {alreadyOwned.map((item) => (
            <Row key={item.id} item={item}>
              <p className="text-sm font-semibold text-white line-clamp-2">{item.chosenGroup?.title}</p>
              <p className="mb-2 truncate text-xs text-gray-400">{item.chosenGroup?.artist}</p>
              <button
                type="button"
                className="text-xs text-gray-400 underline underline-offset-2 hover:text-white"
                onClick={() => setOpenPicker(openPicker === item.id ? null : item.id)}
              >
                {openPicker === item.id ? 'Close' : 'Wrong album?'}
              </button>
              {openPicker === item.id && picker(item, false)}
            </Row>
          ))}
        </Section>
      )}
    </div>
  );
}
