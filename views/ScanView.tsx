import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { toast } from 'sonner';
import { BulkCapture } from '../components/BulkCapture';
import { Scanner } from '../components/Scanner';
import { useScanContext } from '../contexts/ScanContext';
import { useCollectionQuery } from '../hooks/useCollection';
import { useIsMobileLayout } from '../hooks/useIsMobileLayout';

const modeClassName = 'flex-1 rounded-full py-2 text-center text-sm font-medium text-gray-400 transition-colors hover:text-white';
const activeModeClassName = 'flex-1 rounded-full py-2 text-center text-sm font-semibold bg-white/10 text-white';

export function ScanView() {
  const { mode } = useSearch({ from: '/scan' });

  return (
    <div className="flex h-full flex-col">
      <nav aria-label="Scan mode" className="mx-4 my-4 flex shrink-0 rounded-full border border-white/10 bg-vinyl-900 p-1 md:mx-auto md:w-80">
        <Link to="/scan" className={mode ? modeClassName : activeModeClassName} aria-current={mode ? undefined : 'page'}>
          Check one
        </Link>
        <Link to="/scan" search={{ mode: 'many' }} className={mode ? activeModeClassName : modeClassName} aria-current={mode ? 'page' : undefined}>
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
