import { toast } from 'sonner';
import type { VinylRecord } from '../types';

const SHOWN = 4;

async function readAsDataUrl(url: string): Promise<string> {
  const picture = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(picture);
  });
}

/** For demo visitors without one of its records to hand. */
export function DemoSleeves({ collection, onPick }: { collection: VinylRecord[]; onPick: (dataUrl: string) => void }) {
  const sleeves = collection.filter(({ coverUrl }) => coverUrl?.startsWith('/demo-data/')).slice(0, SHOWN);
  if (sleeves.length === 0) return null;

  return (
    <div className="w-full max-w-xs text-center">
      <p className="mb-2 text-sm text-gray-400">No sleeve to hand? Scan one of these.</p>
      <ul className="grid grid-cols-4 gap-2">
        {sleeves.map(({ id, title, coverUrl }) => (
          <li key={id}>
            <button
              type="button"
              aria-label={`Scan ${title}`}
              onClick={() => void readAsDataUrl(coverUrl!).then(onPick, () => toast.error("That sleeve couldn't be loaded."))}
              className="block w-full overflow-hidden rounded-lg transition-opacity hover:opacity-80"
            >
              <img src={coverUrl} alt="" className="aspect-square w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
