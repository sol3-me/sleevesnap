import React from 'react';
import { GuessStanding, guessBadge, rankGuesses } from '../lib/aiGuessFields';
import { ScanVisionSuggestion } from '../types';

const STANDING_STYLES: Record<GuessStanding, string> = {
  matched: 'border-green-500/50 bg-green-500/15 text-green-300',
  found: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  unknown: 'border-white/15 bg-white/5 text-gray-300',
};

interface AiGuessChipsProps {
  guesses: ScanVisionSuggestion[];
  /** Fill every field from this guess (and show its pre-fetched results if it has any). */
  onApplyGuess: (guess: ScanVisionSuggestion) => void;
}

/**
 * Whole-guess chips, coloured by what came of each guess.
 * Split out from AiGuessSearchFields so the scan result page can show these
 * suggestions and the editable search fields as visually separate groups.
 */
export const AiGuessChips: React.FC<AiGuessChipsProps> = ({ guesses, onApplyGuess }) => (
  <div className="flex flex-wrap gap-2">
    {rankGuesses(guesses).map((guess, idx) => {
      const { standing, label } = guessBadge(guess);
      return (
        <button
          key={`${guess.artist}-${guess.title}-${idx}`}
          onClick={() => onApplyGuess(guess)}
          className={`rounded-xl border px-3 py-1.5 text-left text-xs transition-colors ${STANDING_STYLES[standing]}`}
        >
          <span className="block font-medium">{`${guess.artist} - ${guess.title}`}</span>
          <span className="block opacity-80">{label}</span>
        </button>
      );
    })}
  </div>
);
