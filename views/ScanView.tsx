import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { toast } from 'sonner';
import { BulkCapture } from '../components/BulkCapture';
import { Scanner } from '../components/Scanner';
import { useScanContext } from '../contexts/ScanContext';
import { setLastAdded } from '../hooks/useLastAdded';
import { useCollectionQuery } from '../hooks/useCollection';
import { useIsMobileLayout } from '../hooks/useIsMobileLayout';

export function ScanView() {
  const { mode } = useSearch({ from: '/scan' });

  return (
    <div className="page flex h-full flex-col">
      <nav aria-label="Scan mode" className="segments mx-4 my-4 shrink-0 md:mx-auto md:w-80">
        <Link to="/scan" className="segment flex-1" activeOptions={{ exact: true }}>
          Check one
        </Link>
        <Link to="/scan" search={{ mode: 'many' }} className="segment flex-1" activeOptions={{ exact: true }}>
          Add many
        </Link>
      </nav>
      <div className="min-h-0 flex-1">{mode === 'many' ? <BulkCapture /> : <CheckOne />}</div>
    </div>
  );
}

function CheckOne() {
  const navigate = useNavigate();
  const isMobileLayout = useIsMobileLayout();
  const { data: collection, isFetched: isCollectionLoaded, isError } = useCollectionQuery();
  const { pendingScanImage, clearPendingScanImage } = useScanContext();

  return (
    <Scanner
      collection={isCollectionLoaded && !isError ? collection : null}
      isMobileLayout={isMobileLayout}
      initialImage={pendingScanImage}
      onInitialImageConsumed={clearPendingScanImage}
      onCancel={() => void navigate({ to: '/' })}
      onScanComplete={(record) => {
        setLastAdded(record.releaseGroupId);
        void navigate({ to: '/', search: { highlight: record.id } });
        toast.success(`Saved "${record.title}" to your collection`);
      }}
      onAlreadyInCollection={(record) => {
        void navigate({ to: '/albums/$albumId', params: { albumId: record.id } });
        toast(`"${record.title}" is already in your collection`);
      }}
    />
  );
}
