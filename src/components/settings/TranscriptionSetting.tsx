import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { announcement, describe, type SettingState } from "@/lib/transcription/setting";
import { cn } from "@/lib/utils";

interface TranscriptionSettingProps {
  /** Null until known: the setting then only holds its place. */
  state: SettingState | null;
  onChoose: (accurate: boolean) => void;
  onDownload: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onCheckAgain: () => void;
  onRetry: () => void;
}

export function TranscriptionSetting({ state, onChoose, onDownload, onCancel, onRemove, onCheckAgain, onRetry }: TranscriptionSettingProps) {
  const group = useRef<HTMLFieldSetElement>(null);
  const pressed = useRef(false);
  const name = useId();
  const status = state?.status;

  // A button that goes away with its state would otherwise drop the keyboard's focus.
  useEffect(() => {
    if (pressed.current && document.activeElement === document.body) group.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, [status]);

  const remove: [string, () => void] = ["Remove download", onRemove];
  const actions: [label: string, run: () => void][] =
    status === "absent"
      ? [["Download", onDownload]]
      : status === "downloading"
        ? [["Cancel", onCancel]]
        : status === "default" || status === "ready"
          ? [remove]
          : status === "slow"
            ? [remove, ["Check again", onCheckAgain]]
            : status === "failed"
              ? [["Try again", onRetry]]
              : [];
  const progress = state?.status === "downloading" ? state : null;
  const percent = progress?.total ? Math.floor((100 * progress.loaded) / progress.total) : 0;
  // The dot is on what recordings will use, so it reaches the model only once that is ready.
  const accurate = status === "ready";

  return (
    // Phones and the app never get the setting, so nothing holds its place there.
    <div aria-hidden={!state || undefined} className={cn("pt-4", !state && "invisible native:hidden [@media(pointer:coarse)]:hidden")}>
      <fieldset ref={group} className="min-w-0">
        <legend className="mb-3 font-medium text-foreground">Transcription</legend>
        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          <Option
            name={name}
            title="Browser default"
            description="Works right away. Nothing to download."
            checked={!accurate}
            onSelect={() => onChoose(false)}
          />
          <Option
            name={name}
            title="More accurate"
            description={describe(state ?? { status: "absent" })}
            checked={accurate}
            // Stays enabled during the check, which would otherwise take the keyboard's focus with it.
            disabled={status !== "default" && status !== "checking" && status !== "ready"}
            onSelect={() => status === "default" && onChoose(true)}
            actions={actions.map(([label, run], index) => (
              // Keyed by place, so that the keyboard stays on Download as it turns into Cancel.
              <Button
                key={index}
                variant="outline"
                size="sm"
                onClick={() => {
                  pressed.current = true;
                  run();
                }}
              >
                {label}
              </Button>
            ))}
          >
            {progress && (
              <div
                role="progressbar"
                aria-label="Speech model download"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-valuetext={describe(progress)}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
            )}
          </Option>
        </div>
      </fieldset>
      {/* Not a "status", which would be one more beside the language's. */}
      <p aria-live="polite" className="sr-only">
        {state ? announcement(state) : ""}
      </p>
    </div>
  );
}

interface OptionProps {
  name: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  /** Buttons about this option, beside its words, or under them on a phone. */
  actions?: ReactNode[];
  children?: ReactNode;
}

function Option({ name, title, description, checked, disabled, onSelect, actions, children }: OptionProps) {
  const id = useId();
  return (
    <div className={cn("relative flex flex-col gap-3 p-3 sm:flex-row sm:items-center", checked && "bg-primary/5")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <input
          type="radio"
          id={id}
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onSelect}
          aria-describedby={`${id}-description`}
          className="relative z-10 mt-1 h-4 w-4 shrink-0 appearance-none rounded-full border border-muted-foreground bg-background ring-offset-background checked:border-[5px] checked:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
        />
        <div className="min-w-0 flex-1">
          {/* Stretched over the option, so that a click anywhere on it chooses it. */}
          <label htmlFor={id} className="text-sm font-medium text-foreground after:absolute after:inset-0">
            {title}
          </label>
          <p id={`${id}-description`} className="mt-1 text-sm text-muted-foreground">
            {description}
          </p>
          {children}
        </div>
      </div>
      {actions && actions.length > 0 && <div className="relative flex shrink-0 flex-wrap gap-2 pl-7 sm:pl-0">{actions}</div>}
    </div>
  );
}
