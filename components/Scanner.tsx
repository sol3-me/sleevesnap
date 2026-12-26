import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import { AdvancedSearchFields, AdvancedSearchFieldsValue } from '../components/AdvancedSearchFields';
import { AiGuessChips } from '../components/AiGuessChips';
import { AiGuessSearchFields } from '../components/AiGuessSearchFields';
import { Icons } from '../components/Icons';
import { ReleaseGroupResultsList } from '../components/ReleaseGroupResultsList';
import { SaveSelectionBar } from '../components/SaveSelectionBar';
import { VinylChoice } from '../components/VinylChoice';
import { ScanSteps } from '../components/ScanSteps';
import { CoverSearchStatus } from '../components/CoverSearchStatus';
import { ScanSummary } from '../components/ScanSummary';
import { SearchOutcome } from '../components/SearchOutcome';
import { UnmatchedForm } from '../components/UnmatchedForm';
import { isDemo } from '../lib/demo/isDemo';
import { DemoSleeves } from './DemoSleeves';
import { QUOTA_TEXT_TONE_CLASSES, ScanQuotaBanner, quotaTone } from '../components/ScanQuotaBanner';
import { CoverChoice, type CoverSource } from '../components/CoverChoice';
import { CoverSwap } from '../components/CoverSwap';
import { LiveLookup } from '../components/LiveLookup';
import { StraightenToggle } from '../components/StraightenToggle';
import { ViewfinderFrame } from '../components/ViewfinderFrame';
import { FocusRing } from '../components/FocusRing';
import { useSaveAlbumMutation, useSaveUnmatchedMutation } from '../hooks/useCollection';
import { useCoverMatches } from '../hooks/useCoverMatches';
import { useFeatures } from '../hooks/useFeatures';
import { useLiveCovers } from '../hooks/useLiveCovers';
import { useRepresentativePreferences } from '../hooks/useRepresentativePreferences';
import { useStraightening } from '../hooks/useStraightening';
import { useTapToFocus } from '../hooks/useTapToFocus';
import { applyFieldEdit, bestGuess, guessToFields } from '../lib/aiGuessFields';
import {
  AlbumSelection,
  canSaveSelection,
  editionsToSave,
  isAlbumSelected,
  officialArtwork,
  pressingToAdd,
  selectAlbum,
  tickedEditions,
  toggleEdition,
} from '../lib/albumSelection';
import { findAlbum, ownedEditionIds, toAlbums } from '../lib/albums';
import { firstShownRelease } from '../lib/filters';
import { coversFromScan, guessBehind } from '../lib/coverMatches';
import { findOwnedAlbum } from '../lib/ownedAlbum';
import { useAuth } from '../contexts/AuthContext';
import { openRearCamera } from '../lib/camera';
import { devicePhotoStore } from '../lib/devicePhotoStore';
import { createKeptPhoto, wasIdentified } from '../lib/keptPhoto';
import { triggerImageDownload } from '../lib/downloadImage';
import { fileToUploadPhoto } from '../lib/resizePhoto';
import { takeSleevePhoto } from '../lib/sleevePhoto';
import { SNAP_TEXT_OUTLINE } from '../lib/snapOutline';
import { viewfinderSquare } from '../lib/viewfinder';
import { logEvent, logWarn } from '../services/telemetry';
import {
  appendScanHistorySearch,
  createScanHistoryEntry,
  deleteScanHistoryEntry,
  getReleaseGroupReleases,
  getScanQuota,
  listScanHistory,
  scanImage,
  searchVinylReleaseGroups,
} from '../services/vinylService';
import {
  AiFailure,
  ScanHistoryEntry,
  ScanProgress,
  ScanQuota,
  ScanVisionSuggestion,
  SearchGroupReleases,
  SearchIntent,
  SearchRelease,
  SearchResultGroup,
  VinylLook,
  VinylRecord,
} from '../types';

const emptySearchFields: AdvancedSearchFieldsValue = { title: '', artist: '', year: '', label: '' };

function intentFromFields(fields: AdvancedSearchFieldsValue): SearchIntent {
  return {
    title: fields.title.trim() || undefined,
    artist: fields.artist.trim() || undefined,
    year: fields.year.trim() || undefined,
    label: fields.label.trim() || undefined,
  };
}

function hasAnyIntentField(fields: AdvancedSearchFieldsValue): boolean {
  return Boolean(fields.title.trim() || fields.artist.trim() || fields.year.trim() || fields.label.trim());
}

type CaptureMethod = 'camera' | 'upload' | 'drag-drop' | 'paste' | 'kept';

/** Matches the stamp-pop animation in index.css. */
const STAMP_MS = 1100;

interface ScannerProps {
  /** Called once the chosen editions are saved, with the first of them. */
  onScanComplete: (record: VinylRecord) => void;
  /** Called when the scanned/selected record was already in the collection — no save occurred, so no API call is needed here. */
  onAlreadyInCollection: (record: VinylRecord) => void;
  onCancel: () => void;
  /** The user's records, or null while they're still loading (so nothing is wrongly called "not owned"). */
  collection: VinylRecord[] | null;
  /** True on narrow/touch layouts — flips which capture method is primary. */
  isMobileLayout?: boolean;
  /** A data URL supplied from outside (e.g. a global clipboard paste). Processed immediately on receipt. */
  initialImage?: string | null;
  /** Called right after `initialImage` has been picked up, so the parent can clear it. */
  onInitialImageConsumed?: () => void;
}

const CameraIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" /><circle cx="12" cy="13" r="3" /></svg>
);

const UploadIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
);

const DownloadIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
);

const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
);

const SearchIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
);

const ChevronDownIcon = ({ className }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}><polyline points="6 9 12 15 18 9" /></svg>
);

const HistoryIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 3" /></svg>
);

type Stage =
  | 'capture'           // camera / file-upload view
  | 'analyzing'         // waiting for /api/scan response
  | 'match_found'       // collection match returned; awaiting user confirmation
  | 'no_match'          // no match; show manual search box
  | 'searching'         // waiting for /api/search response
  | 'search_results'    // search results ready; user picks one
  | 'history';          // browsing past AI-assisted scans

export const Scanner: React.FC<ScannerProps> = ({
  onScanComplete,
  onAlreadyInCollection,
  onCancel,
  collection,
  isMobileLayout = false,
  initialImage,
  onInitialImageConsumed,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isMounted = useRef(true);
  const { ring, onPointerDown } = useTapToFocus(videoRef);
  const { liveLookup } = useFeatures();
  const [isStraightening, setIsStraightening] = useStraightening();
  const liveCovers = useLiveCovers(liveLookup);
  const isLiveMatchDoubted = useRef(false);
  const skipOwnedCheck = useRef(false);

  const [stage, setStage] = useState<Stage>('capture');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);  // base64
  const [error, setError] = useState<string | null>(null);
  // Pixel rect of the square viewfinder within its container — measured so the
  // capture crop matches exactly what the user framed. Also drives the stamp animation.
  const [frameRect, setFrameRect] = useState({ size: 0, left: 0, top: 0 });
  // Plays the stamp over the photo just taken, while it's already being analysed.
  const [isStamping, setIsStamping] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress>({ step: 'collection' });

  const { user } = useAuth();
  const userId = user?.uid ?? '';
  const keptPhoto = useMemo(() => createKeptPhoto(devicePhotoStore, userId), [userId]);
  const [photoToRetry, setPhotoToRetry] = useState<string | null>(null);
  const offerKeptPhoto = useCallback(() => void keptPhoto.load().then(setPhotoToRetry), [keptPhoto]);
  useEffect(offerKeptPhoto, [offerKeptPhoto]);

  // match_found state
  const [matchedRecord, setMatchedRecord] = useState<VinylRecord | null>(null);
  const matchedAlbum = matchedRecord && collection ? findAlbum(toAlbums(collection), matchedRecord.id) : undefined;
  const [isSwappingCover, setIsSwappingCover] = useState(false);

  // search state
  const [searchFields, setSearchFields] = useState<AdvancedSearchFieldsValue>(emptySearchFields);
  const [foundGroups, setSearchGroups] = useState<SearchResultGroup[]>([]);
  /** True when nothing matched, so the results are only similar. */
  const [isLoose, setIsLoose] = useState(false);
  const searchFormRef = useRef<HTMLDivElement>(null);
  // What the user has ticked but not saved. New results start again.
  const [selection, setSelection] = useState<AlbumSelection | null>(null);
  useEffect(() => setSelection(null), [foundGroups]);
  // The look chosen for the pressing being added. Null is plain black, undefined not chosen.
  const [vinyl, setVinyl] = useState<VinylLook | null>();
  useEffect(() => setVinyl(undefined), [foundGroups, selection?.albumId]);
  const [chosenCover, setChosenCover] = useState<CoverSource>('musicbrainz');
  /** The album that turned out to have no official artwork, which leaves only the photo. */
  const [albumWithoutArt, setAlbumWithoutArt] = useState<string | null>(null);
  const saveAlbum = useSaveAlbumMutation();
  const saveUnmatched = useSaveUnmatchedMutation();
  const [isSavingUnmatched, setIsSavingUnmatched] = useState(false);
  useEffect(() => setIsSavingUnmatched(false), [foundGroups, stage]);
  const preferences = useRepresentativePreferences();
  const [groupReleases, setGroupReleases] = useState<Record<string, SearchGroupReleases>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [loadingGroupIds, setLoadingGroupIds] = useState<Record<string, true>>({});
  const [aiGuesses, setAiGuesses] = useState<ScanVisionSuggestion[]>([]);
  // Collapsed to a one-line summary once results exist, so the results the
  // user just scanned for are visible without scrolling past the search
  // form that produced them. Expandable again via "Edit".
  const [isSearchFormExpanded, setIsSearchFormExpanded] = useState(true);

  // scan history state — synchronous ref alongside the state so a freshly
  // created entry's id is available immediately to the search that follows
  // it in the same call chain, without waiting on a state update to flush.
  const scanHistoryIdRef = useRef<string | null>(null);
  const [resumedImageUrl, setResumedImageUrl] = useState<string | null>(null);
  const [historyEntries, setHistoryEntries] = useState<ScanHistoryEntry[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const [quota, setQuota] = useState<ScanQuota | null>(null);
  const [limitReached, setLimitReached] = useState(false);
  /** Null unless the AI couldn't be reached. Admins get the reasons, everyone else an empty list. */
  const [aiFailures, setAiFailures] = useState<AiFailure[] | null>(null);
  const refreshQuota = useCallback(() => {
    getScanQuota()
      .then(setQuota)
      .catch((err) => logWarn('scanner', 'Failed to load scan quota', { error: err instanceof Error ? err.message : String(err) }));
  }, []);
  useEffect(() => {
    refreshQuota();
  }, [refreshQuota]);

  const displayImageSrc = capturedImage ? `data:image/jpeg;base64,${capturedImage}` : resumedImageUrl;

  // ── Camera helpers ──────────────────────────────────────────────────────────

  const startCamera = useCallback(async () => {
    setError(null);
    // Reset readiness while acquiring/attaching a new stream.
    setIsVideoReady(false);
    try {
      const stream = await openRearCamera(navigator.mediaDevices);
      // Trying lenses can take a moment; don't leave the camera on if the user has gone.
      if (!isMounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setIsStreaming(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setError('Unable to access camera. Please try uploading a file.');
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreaming(false);
    setIsVideoReady(false);
  }, []);

  // Attach an already-acquired stream once the video element mounts.
  useEffect(() => {
    if (isStreaming && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [isStreaming]);

  // Camera access is only requested when the user explicitly taps the
  // camera button (handleOpenCamera below) — never on mount. Requesting
  // getUserMedia eagerly on mount meant the permission prompt could appear
  // before the user had chosen to use the camera at all, and pressing the
  // (already-streaming) shutter never re-triggered a fresh request.
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  const handleOpenCamera = useCallback(() => {
    void startCamera();
  }, [startCamera]);

  // Keep the square viewfinder sized/centered on the video container, so the
  // overlay the user frames against and the crop taken on capture always agree.
  useEffect(() => {
    if (!isStreaming) return;
    const container = videoContainerRef.current;
    if (!container) return;

    const updateFrameRect = () => {
      setFrameRect(viewfinderSquare(container.getBoundingClientRect()));
    };

    updateFrameRect();
    const observer = new ResizeObserver(updateFrameRect);
    observer.observe(container);
    return () => observer.disconnect();
  }, [isStreaming]);

  // ── Image capture ───────────────────────────────────────────────────────────

  const captureFromCamera = useCallback(() => {
    const video = videoRef.current;
    const container = videoContainerRef.current;
    if (!video || !container) return;
    if (!isVideoReady || video.videoWidth === 0 || video.videoHeight === 0) {
      setError('Camera is still warming up. Please try again.');
      return;
    }

    // Take the frame before anything else: any delay here is time for the phone
    // to move and blur the photo. The stamp then plays over the finished photo.
    const photo = takeSleevePhoto(video, container.getBoundingClientRect(), isStraightening);
    setIsStamping(true);
    window.setTimeout(() => setIsStamping(false), STAMP_MS);
    const isDoubted = isLiveMatchDoubted.current;
    stopCamera();
    processImage(photo, 'camera', isDoubted);
  }, [isVideoReady, stopCamera, isStraightening]);

  /** Shared by file-input selection and drag-and-drop. */
  const handleFile = useCallback((file: File, method: CaptureMethod) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      stopCamera();
      processImage(dataUrl, method);
    };
    reader.readAsDataURL(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopCamera]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file, 'upload');
    e.target.value = '';
  };

  // ── Drag-and-drop (desktop) ─────────────────────────────────────────────────

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file, 'drag-drop');
  };

  // ── Image pasted from outside this component (e.g. global clipboard paste) ──

  useEffect(() => {
    if (initialImage) {
      stopCamera();
      processImage(initialImage, 'paste');
      onInitialImageConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialImage]);

  /** Extract bare base64 from a data-URL and kick off the scan */
  const processImage = (dataUrl: string, method: CaptureMethod, isMatchDoubted = false) => {
    const base64 = dataUrl.split(',')[1] ?? dataUrl;
    const approxBytes = Math.round((base64.length * 3) / 4);
    logEvent('scanner', 'Image captured', { method, approxKB: Math.round(approxBytes / 1024) });
    setCapturedImage(base64);
    skipOwnedCheck.current = isMatchDoubted;
    void analyzeImage(base64);
  };

  /** Looks the photo up as if its album weren't owned, after the user says the match is wrong. */
  const rejectOwnedMatch = () => {
    if (!capturedImage) return;
    skipOwnedCheck.current = true;
    void analyzeImage(capturedImage);
  };

  const retryKeptPhoto = () => {
    if (!photoToRetry) return;
    stopCamera();
    processImage(photoToRetry, 'kept');
  };

  const discardKeptPhoto = () => {
    setPhotoToRetry(null);
    void keptPhoto.forget();
  };

  // ── Scan history (persists AI-assisted scans so they can be revisited
  //    without spending more vision-API budget) ───────────────────────────────

  /** Best-effort — a failure here shouldn't block the live scan flow. */
  const persistScanHistory = async (
    base64Image: string,
    visionGuesses: ScanVisionSuggestion[],
    suggestedQuery: string | undefined,
  ) => {
    try {
      const entry = await createScanHistoryEntry({
        capturedImage: base64Image,
        visionGuesses,
        suggestedQuery,
      });
      scanHistoryIdRef.current = entry.id;
    } catch (err) {
      logWarn('scanner', 'Failed to save scan history entry', { error: err instanceof Error ? err.message : String(err) });
    }
  };

  // ── Scan (pHash matching) ───────────────────────────────────────────────────

  const analyzeImage = async (base64: string) => {
    setError(null);
    setLimitReached(false);
    setAiFailures(null);
    setScanProgress({ step: 'collection' });
    setStage('analyzing');
    const kept = keptPhoto.keep(base64);
    const startedAt = performance.now();
    try {
      const result = await scanImage(base64, setScanProgress, skipOwnedCheck.current);
      const ms = Math.round(performance.now() - startedAt);
      refreshQuota();
      if (wasIdentified(result)) {
        setPhotoToRetry(null);
        void kept.then(keptPhoto.forget);
      }
      if (result.matched === true) {
        logEvent('scanner', 'Matched existing collection item', {
          artist: result.record.artist,
          title: result.record.title,
          ms,
        });
        setMatchedRecord(result.record);
        setStage('match_found');
      } else if (result.notAlbumCover) {
        // Deliberately does not touch aiGuesses/persistScanHistory/applyGuess —
        // there is nothing to show or save here, and no search to run.
        logEvent('scanner', 'AI declined — photo does not look like a record sleeve', { ms });
        setAiGuesses([]);
        setError("That doesn't look like a record sleeve. Fill the frame with just the album cover and try again.");
        setStage('no_match');
      } else if (result.limitReached) {
        logEvent('scanner', 'Daily AI scan limit reached', { ms });
        setAiGuesses([]);
        setLimitReached(true);
        setStage('no_match');
      } else if (result.aiUnavailable) {
        logWarn('scanner', 'AI unreachable', { ms, failures: result.aiFailures });
        setAiGuesses([]);
        setAiFailures(result.aiFailures ?? []);
        setStage('no_match');
      } else if (result.vision?.guesses?.length) {
        const guesses = result.vision.guesses;
        const top = bestGuess(guesses)!;
        logEvent('scanner', 'AI guesses returned', {
          guessCount: guesses.length,
          validatedCount: guesses.filter((g) => g.validated).length,
          autoFilled: `${top.artist} - ${top.title}`,
          suggestedQuery: result.vision.suggestedQuery,
          ms,
        });
        setAiGuesses(guesses);
        await persistScanHistory(base64, guesses, result.vision.suggestedQuery);
        applyGuess(top);
      } else {
        logEvent('scanner', 'No match and no suggestions — falling back to manual search', { ms });
        setAiGuesses([]);
        setStage('no_match');
      }
    } catch (err) {
      logWarn('scanner', 'Scan request failed', { error: err instanceof Error ? err.message : String(err) });
      setError(err instanceof Error ? err.message : 'Failed to analyse image.');
      setStage('no_match');
    }
  };

  // ── Manual search ───────────────────────────────────────────────────────────

  const showResults = (intent: SearchIntent, groups: SearchResultGroup[], loose: boolean) => {
    setError(null);
    setGroupReleases({});
    setExpandedGroups({});
    setLoadingGroupIds({});
    setSearchGroups(groups);
    setIsLoose(loose);
    setStage('search_results');
    // Collapsed even with no results, so what to do next isn't pushed off a phone's screen.
    setIsSearchFormExpanded(false);

    // Best-effort — a failure here shouldn't block showing the results.
    if (scanHistoryIdRef.current) {
      appendScanHistorySearch(scanHistoryIdRef.current, intent, groups, loose).catch((err) => {
        logWarn('scanner', 'Failed to append search to scan history', { error: err instanceof Error ? err.message : String(err) });
      });
    }
  };

  const runGroupedSearch = async (intent: SearchIntent) => {
    setError(null);
    setStage('searching');
    const startedAt = performance.now();
    try {
      const page = await searchVinylReleaseGroups({ mode: 'indexed', intent, loosen: true, page: 1, pageSize: 5 });
      logEvent('scanner', 'Grouped search results', {
        intent,
        resultCount: page.groups.length,
        total: page.total,
        isLoose: page.isLoose,
        top: page.groups.slice(0, 3).map((g) => `${g.artist} - ${g.title}`),
        ms: Math.round(performance.now() - startedAt),
      });
      showResults(intent, page.groups, page.isLoose ?? false);
    } catch (err) {
      logWarn('scanner', 'Grouped search failed', {
        intent,
        error: err instanceof Error ? err.message : String(err),
      });
      setSearchGroups([]);
      setError('Search failed. Please try again.');
      setStage('no_match');
    }
  };

  const handleSearch = async () => {
    if (!hasAnyIntentField(searchFields)) return;
    await runGroupedSearch(intentFromFields(searchFields));
  };

  /**
   * Fills all fields from a guess. When the scan already looked this guess up,
   * show what it found, even if that's nothing, instead of searching again.
   */
  const applyGuess = (guess: ScanVisionSuggestion) => {
    const fields = guessToFields(guess);
    setSearchFields(fields);

    const intent = intentFromFields(fields);
    if (guess.matchedGroups?.length) showResults(intent, guess.matchedGroups, false);
    else if (guess.similarGroups) showResults(intent, guess.similarGroups, true);
    else void runGroupedSearch(intent);
  };

  /** From the live camera to the search form, without a photo. */
  const searchByName = () => {
    stopCamera();
    flushSync(() => setStage('no_match'));
    editTitle();
  };

  /** Opens the form on the title, which is usually the part that's wrong. */
  const editTitle = () => {
    // Phones only open the keyboard for a field focused during the tap itself.
    flushSync(() => setIsSearchFormExpanded(true));
    searchFormRef.current?.querySelector('input')?.focus();
  };

  const downloadCapturedImage = () => {
    if (!capturedImage) return;
    triggerImageDownload(capturedImage, `sleevesnap-scan-${Date.now()}.jpg`);
  };

  // ── Covers ──────────────────────────────────────────────────────────────────

  const {
    groups: searchGroups,
    matches: coverMatchIds,
    state: coverSearch,
    lookFurther,
  } = useCoverMatches({
    groups: foundGroups,
    isActive: stage === 'search_results',
    others: aiGuesses.flatMap((guess) => [...(guess.matchedGroups ?? []), ...(guess.similarGroups ?? [])]),
    known: coversFromScan(aiGuesses, foundGroups),
    intent: intentFromFields(searchFields),
    widensAlone: isLoose || foundGroups.length === 0,
    getPhoto: async () => {
      const photo = await sleevePhoto();
      return photo ? { photo } : undefined;
    },
    canReorder: () => selection === null && !Object.values(expandedGroups).some(Boolean),
  });

  const topGroup = searchGroups[0];
  const sourceGuess = guessBehind(aiGuesses, foundGroups);
  const isTopMatched = topGroup !== undefined && coverMatchIds.includes(topGroup.releaseGroupId);

  /** Looks further by the cover. Once that's been tried, or without a photo, only better words can help. */
  const rejectResults = () => {
    if (stage === 'search_results' && displayImageSrc && coverSearch !== 'none') lookFurther();
    else editTitle();
  };

  // ── Choose & save ───────────────────────────────────────────────────────────

  const ownedAlbumFor = (group: SearchResultGroup) => {
    const owned = collection && findOwnedAlbum(collection, group);
    return owned ? findAlbum(toAlbums(collection), owned.id) : undefined;
  };

  const toggleRelease = (release: SearchRelease, group: SearchResultGroup) => {
    if (!release.musicBrainzId) return;
    setError(null);
    setSelection(toggleEdition(selection, group.releaseGroupId, ownedEditionIds(ownedAlbumFor(group)), release.musicBrainzId));
  };

  const chooseAlbum = (group: SearchResultGroup) => {
    setError(null);
    const edition = loadReleases(group).then((releases) => firstShownRelease(releases, preferences)?.musicBrainzId);
    void selectAlbum(group.releaseGroupId, edition, setSelection);
  };

  const selectedGroup = searchGroups.find((group) => group.releaseGroupId === selection?.albumId);
  const selectedAlbum = selectedGroup && ownedAlbumFor(selectedGroup);
  const editions = selection
    ? editionsToSave(selection, groupReleases[selection.albumId]?.releases ?? [], selectedAlbum?.records ?? [])
    : [];
  const canSave = collection !== null && canSaveSelection(selection, ownedEditionIds(selectedAlbum));
  const isNewAlbum =
    collection !== null && !selectedAlbum && selectedGroup !== undefined && isAlbumSelected(selection, selectedGroup.releaseGroupId);
  const hasArtwork = selectedGroup?.releaseGroupId !== albumWithoutArt;
  const coverSource = hasArtwork ? chosenCover : 'user';
  const newPressing =
    selectedGroup && isAlbumSelected(selection, selectedGroup.releaseGroupId)
      ? pressingToAdd({ ...selectedGroup, id: selectedGroup.releaseGroupId }, editions, selectedAlbum?.records ?? [], coverSource === 'user' ? (capturedImage ?? undefined) : undefined)
      : undefined;

  const selectionSummary = () => {
    if (!selectedGroup || !isAlbumSelected(selection, selectedGroup.releaseGroupId)) return 'Choose an album or edition above.';
    if (selection?.edition === 'finding') return `${selectedGroup.title} · finding an edition…`;
    if (collection === null) return "Your collection hasn't loaded yet.";
    if (!canSave) return 'No changes to save.';
    if (editions.length === 0) return `${selectedGroup.title} · you can choose your edition later`;
    const [first] = editions;
    const chosen = editions.length === 1 ? [first.format, first.year].filter(Boolean).join(', ') : `${editions.length} editions`;
    return [selectedGroup.title, chosen].filter(Boolean).join(' · ');
  };

  const saveSelection = async () => {
    if (!selectedGroup || !canSave) return;
    setError(null);
    const photo = isNewAlbum ? await sleevePhoto() : undefined;
    if (isNewAlbum && displayImageSrc && !photo && coverSource === 'user' && hasArtwork) {
      setError("Your photo couldn't be loaded. Try again, or use the official artwork.");
      return;
    }
    try {
      const [saved] = await saveAlbum.mutateAsync({
        albumId: selectedGroup.releaseGroupId,
        artist: selectedGroup.artist,
        title: selectedGroup.title,
        editions,
        releaseDate: selectedGroup.firstReleaseDate,
        photo,
        coverSource: photo && coverSource,
        vinyl: newPressing && vinyl,
      });
      logEvent('scanner', 'Saved to collection', { artist: saved.artist, title: saved.title, editions: editions.length });
      onScanComplete(saved);
    } catch (err) {
      logWarn('scanner', 'Save failed', { title: selectedGroup.title, error: err instanceof Error ? err.message : String(err) });
      setError(err instanceof Error ? err.message : 'Failed to save album.');
    }
  };

  /** The photo of this sleeve, fetched again when it comes from an earlier scan. */
  const sleevePhoto = async (): Promise<string | undefined> => {
    if (capturedImage) return capturedImage;
    if (!resumedImageUrl) return undefined;
    try {
      return await fileToUploadPhoto(await (await fetch(resumedImageUrl)).blob());
    } catch (err) {
      logWarn('scanner', 'Could not load the earlier photo', { error: err instanceof Error ? err.message : String(err) });
      return undefined;
    }
  };

  const saveWithoutMatch = async (album: { title: string; artist: string; vinyl: VinylLook | null }) => {
    setError(null);
    try {
      const { record, isNew } = await saveUnmatched.mutateAsync({ ...album, photo: await sleevePhoto() });
      if (isNew) onScanComplete(record);
      else onAlreadyInCollection(record);
    } catch (err) {
      logWarn('scanner', 'Saving without a match failed', { error: err instanceof Error ? err.message : String(err) });
      setError(err instanceof Error ? err.message : 'Failed to save album.');
    }
  };

  // ── Reset ───────────────────────────────────────────────────────────────────

  const reset = () => {
    setCapturedImage(null);
    setResumedImageUrl(null);
    setChosenCover('musicbrainz');
    setAlbumWithoutArt(null);
    scanHistoryIdRef.current = null;
    setMatchedRecord(null);
    setSearchFields(emptySearchFields);
    setSearchGroups([]);
    setGroupReleases({});
    setExpandedGroups({});
    setLoadingGroupIds({});
    setAiGuesses([]);
    setIsSearchFormExpanded(true);
    setAiFailures(null);
    setError(null);
    offerKeptPhoto();
    setStage('capture');
  };

  // ── History (browse / resume / delete past AI-assisted scans) ──────────────

  const openHistory = async () => {
    setError(null);
    setStage('history');
    setIsLoadingHistory(true);
    try {
      const entries = await listScanHistory();
      setHistoryEntries(entries);
    } catch (err) {
      logWarn('scanner', 'Failed to load scan history', { error: err instanceof Error ? err.message : String(err) });
      setError('Failed to load scan history.');
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const resumeHistoryEntry = (entry: ScanHistoryEntry) => {
    setError(null);
    setCapturedImage(null);
    setResumedImageUrl(entry.imageUrl);
    setMatchedRecord(null);
    scanHistoryIdRef.current = entry.id;
    setAiGuesses(entry.visionGuesses);

    const lastSearch = entry.searches[entry.searches.length - 1];
    setGroupReleases({});
    setExpandedGroups({});
    setLoadingGroupIds({});

    if (lastSearch) {
      setSearchFields({
        title: lastSearch.intent.title ?? '',
        artist: lastSearch.intent.artist ?? '',
        year: lastSearch.intent.year ?? '',
        label: lastSearch.intent.label ?? '',
      });
      setSearchGroups(lastSearch.resultGroups);
      setIsLoose(lastSearch.isLoose ?? false);
      setStage('search_results');
      setIsSearchFormExpanded(false);
    } else {
      const topGuess = bestGuess(entry.visionGuesses);
      setSearchFields(topGuess ? guessToFields(topGuess) : emptySearchFields);
      setSearchGroups([]);
      setStage('no_match');
    }
  };

  const deleteHistoryEntry = async (id: string) => {
    try {
      await deleteScanHistoryEntry(id);
      setHistoryEntries((prev) => prev.filter((entry) => entry.id !== id));
    } catch (err) {
      logWarn('scanner', 'Failed to delete scan history entry', { error: err instanceof Error ? err.message : String(err) });
      setError('Failed to delete scan history entry.');
    }
  };

  /** Every album has at least one edition, so none means they couldn't be loaded. */
  const loadReleases = async ({ releaseGroupId: groupId }: SearchResultGroup): Promise<SearchRelease[]> => {
    if (groupReleases[groupId]) return groupReleases[groupId].releases;

    setLoadingGroupIds((prev) => ({ ...prev, [groupId]: true }));
    try {
      const details = await getReleaseGroupReleases(groupId);
      if (details.releases.length > 0) setGroupReleases((prev) => ({ ...prev, [groupId]: details }));
      return details.releases;
    } catch (err) {
      logWarn('scanner', 'Failed to load editions', { error: err instanceof Error ? err.message : String(err) });
      return [];
    } finally {
      setLoadingGroupIds((prev) => {
        const next = { ...prev };
        delete next[groupId];
        return next;
      });
    }
  };

  const toggleGroupExpanded = async (group: SearchResultGroup) => {
    const { releaseGroupId } = group;
    const willOpen = !expandedGroups[releaseGroupId];
    setExpandedGroups((prev) => ({ ...prev, [releaseGroupId]: willOpen }));
    if (willOpen && !loadingGroupIds[releaseGroupId] && (await loadReleases(group)).length === 0) {
      setExpandedGroups((prev) => ({ ...prev, [releaseGroupId]: false }));
      toast.error(`The editions of "${group.title}" couldn't be loaded. Please try again in a moment.`);
    }
  };

  const renderAlbumAction = (group: SearchResultGroup) => {
    const isSelected = isAlbumSelected(selection, group.releaseGroupId);
    return (
      <button
        type="button"
        aria-pressed={isSelected}
        disabled={saveAlbum.isPending}
        onClick={() => (isSelected ? setSelection(null) : chooseAlbum(group))}
        className={`btn w-full sm:min-w-[130px] ${
          isSelected
            ? 'border border-green-500/40 bg-green-500/15 text-green-400'
            : 'btn-main'
        }`}
      >
        {isSelected && <Icons.Check />}
        {isSelected ? 'Selected' : 'Use this'}
      </button>
    );
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-vinyl-950 text-white p-4 md:p-8">
      {/* Header — a 3-column grid (not just justify-between) so the quota
          text sits exactly centered between the title and Close button
          regardless of either's width. */}
      <div className="grid grid-cols-3 items-center mb-4 md:mb-6">
        <h2 className="justify-self-start text-2xl md:text-3xl font-bold tracking-tight text-white">Scan</h2>
        {quota && !isDemo && stage !== 'analyzing' && !(stage === 'capture' && isStreaming) ? (
          <span className={`justify-self-center text-center text-[11px] md:text-sm font-medium ${QUOTA_TEXT_TONE_CLASSES[quotaTone(quota)]}`}>
            {quota.remaining} of {quota.limit} AI scans left today
          </span>
        ) : (
          <span />
        )}
        <button
          onClick={onCancel}
          className="btn btn-quiet justify-self-end px-4"
        >
          Close
        </button>
      </div>

      {/* Low/exhausted-quota nudge — the remaining count itself now lives in
          the header above. Hidden while the camera viewfinder is open (no
          room, and the user is mid-capture) and during the brief
          analyzing/saving overlays. */}
      {quota && stage !== 'analyzing' && !(stage === 'capture' && isStreaming) && (
        <ScanQuotaBanner quota={quota} onViewHistory={() => void openHistory()} />
      )}

      {/* ── Chooser (capture stage, camera not yet open, nothing captured) ── */}
      {stage === 'capture' && !isStreaming && !capturedImage && (
        <div
          className={`flex-1 flex flex-col items-center justify-center gap-6 p-6 rounded-3xl border-2 border-dashed transition-colors ${isDraggingOver ? 'border-vinyl-accent bg-vinyl-accent/10' : 'border-white/10 bg-vinyl-900/60'
            }`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {error && (
            <div className="bg-red-500/10 border border-red-500/25 text-red-300 p-3 rounded-xl text-center text-sm w-full max-w-xs">
              {error}
            </div>
          )}

          {photoToRetry && (
            <div className="flex w-full max-w-xs items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
              <img src={`data:image/jpeg;base64,${photoToRetry}`} alt="Your last photo" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-gray-200">Your last photo wasn't identified.</p>
                <div className="mt-2 flex items-center gap-4 text-sm">
                  <button
                    type="button"
                    onClick={retryKeptPhoto}
                    className="btn-small btn-main"
                  >
                    Try it again
                  </button>
                  <button type="button" onClick={discardKeptPhoto} className="py-1.5 text-gray-400 transition-colors hover:text-white">
                    Discard
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 w-full max-w-xs">
            {isMobileLayout ? (
              <>
                <button
                  onClick={handleOpenCamera}
                  className="btn btn-main w-full flex-col rounded-2xl py-6"
                >
                  <CameraIcon />
                  Take Photo
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-quiet w-full"
                >
                  <UploadIcon />
                  Upload Image
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-main w-full flex-col rounded-2xl py-10"
                >
                  <UploadIcon />
                  Upload Image
                </button>
                <button
                  onClick={handleOpenCamera}
                  className="btn btn-quiet w-full"
                >
                  <CameraIcon />
                  Use Webcam
                </button>
              </>
            )}
          </div>

          {isDemo && collection && <DemoSleeves collection={collection} onPick={(photo) => processImage(photo, 'upload')} />}

          {!isMobileLayout && (
            <p className="text-xs text-gray-500 text-center max-w-xs">
              Drag and drop an image here, or paste (Ctrl/Cmd+V) a screenshot from anywhere on the site.
            </p>
          )}

          <button
            onClick={() => void openHistory()}
            className="btn btn-quiet"
          >
            <HistoryIcon />
            View past scans
          </button>

          <input
            type="file"
            accept="image/*"
            ref={fileInputRef}
            className="hidden"
            onChange={handleFileInputChange}
          />
        </div>
      )}

      {/* ── Live camera feed (camera stage, streaming) ── */}
      {stage === 'capture' && isStreaming && (
        // Fills a phone's screen, like its own camera app.
        <div className="fixed inset-0 z-40 flex flex-col bg-vinyl-950 md:static md:min-h-0 md:flex-1">
          {/* Video + viewfinder — the square frame is what actually gets captured. */}
          <div
            ref={videoContainerRef}
            onPointerDown={onPointerDown}
            className="flex-1 min-h-0 relative overflow-hidden bg-vinyl-900 md:rounded-3xl md:border md:border-white/10"
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => {
                void videoRef.current?.play().catch(() => {
                  // If autoplay is gated, keep UI usable and let user try capture again.
                });
                setIsVideoReady(true);
              }}
              className="absolute inset-0 w-full h-full object-cover"
            />

            {frameRect.size > 0 && (liveCovers && collection ? (
              <LiveLookup
                videoRef={videoRef}
                containerRef={videoContainerRef}
                square={frameRect}
                covers={liveCovers}
                collection={collection}
                isDoubted={isLiveMatchDoubted}
                isStraightening={isStraightening}
                onOpen={(album) => onAlreadyInCollection(album.cover)}
              />
            ) : (
              <ViewfinderFrame square={frameRect} isCapturing={false} />
            ))}
            <FocusRing at={ring} />
            <StraightenToggle isOn={isStraightening} onChange={setIsStraightening} />
          </div>

          {/* Controls — in normal document flow so they can never be clipped by an
              overflowing ancestor, with safe-area clearance for notched phones. */}
          <div className="shrink-0 flex items-center justify-center gap-10 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              onClick={stopCamera}
              className="rounded-full bg-white/10 p-4 transition-colors hover:bg-white/20"
              aria-label="Cancel camera"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>

            <button
              onClick={captureFromCamera}
              disabled={!isVideoReady}
              className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center transition-colors hover:bg-white/20 disabled:opacity-40"
              aria-label="Capture"
            >
              <div className="w-16 h-16 bg-white rounded-full" />
            </button>

            <button
              onClick={searchByName}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
              aria-label="Search by name"
            >
              <Icons.Search />
            </button>
          </div>
        </div>
      )}

      {/* ── Analysing (captured still + progress overlay) ── */}
      {stage === 'analyzing' && capturedImage && (
        <div className="flex-1 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-xs aspect-square rounded-3xl overflow-hidden bg-black border border-white/10">
            <img
              src={`data:image/jpeg;base64,${capturedImage}`}
              alt="Captured"
              className="absolute inset-0 w-full h-full object-contain"
            />
            {isStamping ? (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="relative px-6 py-2 rounded-xl border-4 border-vinyl-accent overflow-hidden animate-stamp-pop shadow-[0_0_0_2px_var(--color-snap-outline),inset_0_0_0_2px_var(--color-snap-outline)]">
                  {/* Outline via 8-direction text-shadow: a scaled copy grows unevenly around wide
                      text, and -webkit-text-stroke ghosts while the stamp is animating. */}
                  <span
                    className="font-black text-2xl tracking-widest uppercase text-vinyl-accent select-none"
                    style={{ textShadow: SNAP_TEXT_OUTLINE }}
                  >
                    Snap!
                  </span>
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 bg-black/70 flex flex-col gap-5 p-6 z-10">
                <p className="text-lg font-bold">Matching sleeve…</p>
                <ScanSteps progress={scanProgress} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Match found ── */}
      {stage === 'match_found' && matchedRecord && (
        <div className="flex-1 flex flex-col gap-4">
          <div className="bg-green-500/10 border border-green-500/25 rounded-2xl p-4">
            <p className="text-green-400 font-semibold mb-1">Found in your collection!</p>
            <p className="text-white font-bold text-lg">{matchedRecord.title}</p>
            <p className="text-gray-400">{matchedRecord.artist}</p>
            {matchedRecord.year && <p className="text-gray-500 text-sm">{matchedRecord.year}</p>}
          </div>

          {capturedImage && (
            <div className="relative w-40 mx-auto">
              <img
                src={`data:image/jpeg;base64,${capturedImage}`}
                alt="Captured sleeve"
                className="w-40 h-40 object-contain rounded-xl bg-vinyl-900"
              />
              <button
                onClick={downloadCapturedImage}
                aria-label="Download photo"
                className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
              >
                <DownloadIcon />
              </button>
            </div>
          )}

          {capturedImage && matchedAlbum && (
            <button type="button" onClick={() => setIsSwappingCover(true)} className="btn-small btn-quiet self-center">
              Use as the cover
            </button>
          )}
          {isSwappingCover && capturedImage && matchedAlbum && (
            <CoverSwap album={matchedAlbum} photo={capturedImage} onClose={() => setIsSwappingCover(false)} />
          )}

          {error && (
            <div className="bg-red-900/80 text-white p-3 rounded text-sm">{error}</div>
          )}

          <div className="flex gap-3 mt-auto">
            <button
              onClick={rejectOwnedMatch}
              className="btn btn-quiet flex-1"
            >
              Not this one
            </button>
            <button
              onClick={() => onAlreadyInCollection(matchedRecord)}
              className="btn btn-main flex-1"
            >
              That's it!
            </button>
          </div>
        </div>
      )}

      {/* ── No match / manual search ── */}
      {(stage === 'no_match' || stage === 'searching' || stage === 'search_results') && (
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto no-scrollbar">
          <ScanSummary
            photoSrc={displayImageSrc ?? undefined}
            onDownloadPhoto={capturedImage ? downloadCapturedImage : undefined}
            top={topGroup}
            isCoverMatch={isTopMatched}
            from={!sourceGuess ? 'search' : sourceGuess === bestGuess(aiGuesses) ? 'best guess' : 'other guess'}
            guess={bestGuess(aiGuesses)}
            isOwned={topGroup && ownedAlbumFor(topGroup) !== undefined}
            fallback={`${
              limitReached
                ? isDemo ? "This sleeve isn't in the demo collection." : 'No AI scans left today.'
                : aiFailures
                  ? "This photo hasn't been checked yet."
                  : "Couldn't identify this record."
            } Search below to find it.`}
          >
            {(topGroup || aiGuesses.length > 0) && (
              <>
                {topGroup && isTopMatched && <div className="flex-1">{renderAlbumAction(topGroup)}</div>}
                <button type="button" onClick={rejectResults} disabled={stage === 'searching' || coverSearch === 'widening'} className="btn btn-quiet">
                  Not this one?
                </button>
              </>
            )}
          </ScanSummary>

          {stage === 'search_results' && coverSearch && !(coverSearch === 'none' && searchGroups.length === 0) && (
            <CoverSearchStatus state={coverSearch} onEditTitle={editTitle} />
          )}

          {error && (
            <div className="bg-red-900/80 text-white p-3 rounded text-sm">{error}</div>
          )}

          {aiFailures && capturedImage && (
            <div role="alert" className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-sm text-amber-200">
              <p>The AI couldn't be reached. This didn't use up a scan.</p>
              {aiFailures.map((failure) => (
                <p key={failure.provider} className="mt-1 text-xs text-amber-200/80">
                  {failure.provider} ({failure.model}): {failure.reason}
                </p>
              ))}
              <button
                type="button"
                onClick={() => void analyzeImage(capturedImage)}
                className="mt-2 rounded-full bg-amber-500/20 px-4 py-1.5 text-xs font-semibold hover:bg-amber-500/30 transition-colors"
              >
                Try again
              </button>
            </div>
          )}

          {/* Search fields — a persistent toggle bar (search icon + summary
              when collapsed, "Search details" when open) collapses/expands
              the form, so the results stay visible without scrolling past
              it once there's something to search for. The AI-suggestion
              pills live outside the toggle entirely: picking a whole guess
              is a one-tap action that shouldn't require expanding the form
              first, and shouldn't disappear when it's collapsed. */}
          <div className="flex flex-col gap-2">
            {aiGuesses.length > 0 && (
              <div className="bg-vinyl-900/70 border border-white/10 rounded-xl p-3">
                <p className="text-xs uppercase tracking-wide text-gray-400 mb-2">
                  AI suggestions
                </p>
                <AiGuessChips guesses={aiGuesses} onApplyGuess={applyGuess} />
                <p className="text-[11px] text-gray-500 mt-2">
                  AI guesses can confuse label text with album titles. Treat these as smart starting points, not final matches.
                </p>
              </div>
            )}

            <button
              onClick={() => setIsSearchFormExpanded((expanded) => !expanded)}
              aria-expanded={isSearchFormExpanded}
              className="flex items-center justify-between gap-2 w-full bg-vinyl-900/70 border border-white/10 rounded-xl px-4 py-3 text-left hover:bg-vinyl-900 transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0 flex-1">
                <SearchIcon className="text-gray-500 shrink-0" />
                <span className="text-sm text-gray-300 truncate">
                  {isSearchFormExpanded
                    ? 'Search details'
                    : [searchFields.title, searchFields.artist, searchFields.year].filter(Boolean).join(' · ') ||
                      'Search'}
                </span>
              </span>
              <span className="flex items-center gap-1 text-xs text-vinyl-accent shrink-0 font-medium">
                {isSearchFormExpanded ? 'Collapse' : 'Edit search'}
                <ChevronDownIcon className={`transition-transform ${isSearchFormExpanded ? 'rotate-180' : ''}`} />
              </span>
            </button>

            {isSearchFormExpanded && (
              <>
                <div ref={searchFormRef} className="bg-vinyl-900/70 border border-white/10 rounded-xl p-3">
                  {aiGuesses.length > 0 ? (
                    <AiGuessSearchFields
                      guesses={aiGuesses}
                      value={searchFields}
                      onChange={(next) => setSearchFields(applyFieldEdit(searchFields, next, aiGuesses))}
                      onSubmit={handleSearch}
                    />
                  ) : (
                    <AdvancedSearchFields value={searchFields} onChange={setSearchFields} onSubmit={handleSearch} />
                  )}
                </div>
                <button
                  onClick={handleSearch}
                  disabled={stage === 'searching' || !hasAnyIntentField(searchFields)}
                  className="btn btn-main"
                >
                  {stage === 'searching' ? '…' : 'Search'}
                </button>
              </>
            )}
          </div>

          {/* Search results — no flex-1/overflow here; the stage container above
              is the single scroll region, so results are never starved of
              height by AI-suggestion chips or the (4-field) search form above them. */}
          <div className="space-y-2">
            {stage === 'search_results' && coverSearch !== 'matched' && !(coverSearch === 'widening' && searchGroups.length === 0) && (
              <SearchOutcome resultCount={searchGroups.length} isLoose={isLoose} onEditTitle={editTitle} onRetake={reset} />
            )}
            <ReleaseGroupResultsList
              groups={searchGroups}
              coverMatchIds={coverMatchIds}
              groupReleases={groupReleases}
              expandedGroups={expandedGroups}
              loadingGroupIds={loadingGroupIds}
              onToggleGroup={(group) => {
                void toggleGroupExpanded(group);
              }}
              renderGroupAction={renderAlbumAction}
              onReleaseAction={toggleRelease}
              getTickedIds={(group) =>
                tickedEditions(selection, group.releaseGroupId, ownedEditionIds(ownedAlbumFor(group)))}
              isReleaseActionDisabled={() => saveAlbum.isPending}
              ownedAlbumId={(group) => ownedAlbumFor(group)?.id}
              showFormatBuckets
              preferences={preferences}
              showGroupLinks={false}
              groupContainerClassName="bg-vinyl-900/70 rounded-xl border border-white/5"
              compact
            />
          </div>

          {stage !== 'searching' &&
            (isSavingUnmatched ? (
              <UnmatchedForm
                title={searchFields.title}
                artist={searchFields.artist}
                photo={capturedImage ?? undefined}
                isSaving={saveUnmatched.isPending}
                onSave={(album) => void saveWithoutMatch(album)}
              />
            ) : (
              <button type="button" onClick={() => setIsSavingUnmatched(true)} className="btn btn-quiet">
                {searchGroups.length > 0 ? 'None of these? Save it without a match' : 'Save it without a match'}
              </button>
            ))}

          <button onClick={reset} className="mt-2 text-sm text-gray-500 hover:text-gray-300 text-center">
            ← Scan again
          </button>

          {stage === 'search_results' && searchGroups.length > 0 && (
            <SaveSelectionBar
              className="bottom-0 mt-auto"
              summary={selectionSummary()}
              canSave={canSave}
              isSaving={saveAlbum.isPending}
              onSave={() => void saveSelection()}
            >
              {(newPressing || isNewAlbum) && (
                <div className="space-y-2">
                  {isNewAlbum && hasArtwork && displayImageSrc && (
                    <CoverChoice
                      artwork={officialArtwork(selectedGroup, editions[0])}
                      photoSrc={displayImageSrc}
                      value={coverSource}
                      disabled={saveAlbum.isPending}
                      onChoose={setChosenCover}
                      onNoArtwork={() => setAlbumWithoutArt(selectedGroup.releaseGroupId)}
                    />
                  )}
                  {newPressing && (
                    <VinylChoice
                      pressing={vinyl === undefined ? newPressing : { ...newPressing, cover: { ...newPressing.cover, vinyl: vinyl ?? undefined } }}
                      disabled={saveAlbum.isPending}
                      onChoose={setVinyl}
                    />
                  )}
                </div>
              )}
            </SaveSelectionBar>
          )}
        </div>
      )}

      {/* ── Scan history (past AI-assisted scans) ── */}
      {stage === 'history' && (
        <div className="flex-1 flex flex-col gap-3 overflow-y-auto no-scrollbar">
          <button
            onClick={() => setStage('capture')}
            className="self-start text-sm text-gray-400 hover:text-white"
          >
            ← Back
          </button>

          {error && (
            <div className="bg-red-900/80 text-white p-3 rounded text-sm">{error}</div>
          )}

          {isLoadingHistory ? (
            <p className="text-gray-500 text-sm text-center py-6">Loading…</p>
          ) : historyEntries.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-6">No past scans yet.</p>
          ) : (
            <div className="space-y-2">
              {historyEntries.map((entry) => {
                const topGuess = entry.visionGuesses[0];
                const label = topGuess
                  ? `${topGuess.artist} - ${topGuess.title}`
                  : entry.suggestedQuery ?? 'Unidentified scan';
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-3 bg-vinyl-900/70 border border-white/5 rounded-xl p-2"
                  >
                    <button
                      onClick={() => resumeHistoryEntry(entry)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left"
                    >
                      {entry.imageUrl && (
                        <img
                          src={entry.imageUrl}
                          alt=""
                          className="w-12 h-12 object-contain rounded-lg bg-vinyl-950 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm text-white truncate">{label}</p>
                        <p className="text-xs text-gray-500">{new Date(entry.createdAt).toLocaleString()}</p>
                      </div>
                    </button>
                    <button
                      onClick={() => void deleteHistoryEntry(entry.id)}
                      aria-label="Delete scan"
                      className="p-2 rounded-full text-gray-400 hover:text-red-400 hover:bg-white/5 transition-colors"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
