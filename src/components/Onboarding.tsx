import { useState } from 'react';
import { SHOW_TYPES } from '../types';
import { BrandMark } from './BrandMark';
import './Onboarding.css';

interface OnboardingProps {
  /** Persist the producer's choices and dismiss the onboarding flow. */
  onComplete: (data: { brandName: string; showTypes: string[] }) => void;
  saving?: boolean;
}

type Step = 'showTypes' | 'brand';

const STEPS: Step[] = ['showTypes', 'brand'];

/**
 * First-run onboarding shown immediately after a new account is created.
 * Walks the producer through naming their brand and picking the kinds of shows
 * they run, so the workspace can be tailored to their world.
 *
 * It opens on the first question. A welcome card used to sit in front of it:
 * a screen with nothing to answer and one button, between creating an account
 * and using it.
 */
export function Onboarding({ onComplete, saving = false }: OnboardingProps) {
  const [step, setStep] = useState<Step>('showTypes');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [otherType, setOtherType] = useState('');
  const [brandName, setBrandName] = useState('');

  function toggleType(type: string) {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type],
    );
  }

  function buildShowTypes(): string[] {
    const trimmedOther = otherType.trim();
    // Replace the generic "Other" chip with whatever the producer typed.
    const base = selectedTypes.filter((t) => t !== 'Other');
    if (selectedTypes.includes('Other') && trimmedOther) base.push(trimmedOther);
    return base;
  }

  function finish() {
    onComplete({ brandName: brandName.trim(), showTypes: buildShowTypes() });
  }

  return (
    <div className="onboarding">
      <div className="onboarding__container">
        <div className="onboarding__head">
          <div className="onboarding__wordmark">
            <BrandMark />
            <span className="onboarding__wordmark-text">I Can Run A Show</span>
          </div>
          <span className="onboarding__count">
            {STEPS.indexOf(step) + 1} of {STEPS.length}
          </span>
        </div>

        {step === 'showTypes' && (
          <div className="onboarding__step">
            <h1 className="onboarding__title">What kind of shows do you make?</h1>
            <p className="onboarding__subtitle">Pick all that apply — you can change this later.</p>

            <div className="onboarding__chips" role="group" aria-label="Show types">
              {SHOW_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`onboarding__chip ${selectedTypes.includes(type) ? 'onboarding__chip--active' : ''}`}
                  onClick={() => toggleType(type)}
                  aria-pressed={selectedTypes.includes(type)}
                >
                  {type}
                </button>
              ))}
            </div>

            {selectedTypes.includes('Other') && (
              <input
                className="onboarding__input"
                value={otherType}
                onChange={(e) => setOtherType(e.target.value)}
                placeholder="Tell us what kind of show"
                aria-label="What kind of show"
                autoFocus
              />
            )}

            <div className="onboarding__actions">
              <button
                className="onboarding__button"
                type="button"
                onClick={() => setStep('brand')}
                disabled={selectedTypes.length === 0}
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {step === 'brand' && (
          <div className="onboarding__step">
            <h1 className="onboarding__title">Name your brand</h1>
            <p className="onboarding__subtitle">
              This is how your production company or show series appears across the app.
            </p>

            <input
              className="onboarding__input"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="e.g. Late Night Laughs"
              aria-label="Brand name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !saving) finish();
              }}
            />

            <div className="onboarding__actions">
              <button
                className="onboarding__button onboarding__button--secondary"
                type="button"
                onClick={() => setStep('showTypes')}
                disabled={saving}
              >
                Back
              </button>
              <button
                className="onboarding__button"
                type="button"
                onClick={finish}
                disabled={saving}
              >
                {saving ? 'Setting up…' : 'Finish'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
