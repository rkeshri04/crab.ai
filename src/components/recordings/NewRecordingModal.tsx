import { useState } from "react";
import { Mic } from "lucide-react";
import { FolderPicker } from "@/components/folder/FolderPicker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FolderTree } from "@/lib/folder-tree";
import { useSubmit } from "@/hooks/use-submit";
import { cn, LANGUAGES } from "@/lib/utils";
import type { NewRecordingInput } from "@/lib/validation";

interface NewRecordingModalProps {
  open: boolean;
  onClose: () => void;
  folderTree: FolderTree;
  /** The open folder, where the recording goes unless another is chosen; null at the top level, where one has to be. */
  currentFolderId: string | null;
  /** The language preselected for each new recording; another choice holds for that recording only. */
  defaultLanguage: string;
  /** Starts the recording. Resolves with the error to show, or null. */
  onStart: (input: NewRecordingInput) => Promise<string | null>;
}

export function NewRecordingModal({ open, onClose, folderTree, currentFolderId, defaultLanguage, onStart }: NewRecordingModalProps) {
  const [title, setTitle] = useState("");
  const [chosenLanguage, setChosenLanguage] = useState<string | null>(null);
  const [chosenFolderId, setChosenFolderId] = useState<string | null>(null);
  const { error, isSubmitting, submit, clearError } = useSubmit();

  // A folder that has gone since it was chosen no longer counts.
  const wantedFolderId = chosenFolderId ?? currentFolderId;
  const folderId = wantedFolderId !== null && folderTree.byId.has(wantedFolderId) ? wantedFolderId : null;
  const language = chosenLanguage ?? defaultLanguage;
  const complete = title.trim() !== "" && folderId !== null;

  const close = () => {
    setTitle("");
    setChosenLanguage(null);
    setChosenFolderId(null);
    clearError();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (complete && (await submit(() => onStart({ title: title.trim(), language, folderId })))) close();
  };

  return (
    // Not dismissed while the recording is being created, so its error isn't lost.
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && !isSubmitting && close()}>
      <DialogContent>
        <DialogHeader>
          <div className="mb-2 flex items-center gap-3 max-sm:justify-center">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Mic className="w-5 h-5 text-primary" />
            </div>
            <DialogTitle className="text-xl">New Recording</DialogTitle>
          </div>
          <DialogDescription>
            Start a new speech-to-text transcription session.
          </DialogDescription>
        </DialogHeader>

        {/* min-w-0: the dialog is a grid, and a long folder path mustn't widen it. */}
        <form onSubmit={handleSubmit} className="min-w-0">
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <Label htmlFor="title">Recording Title</Label>
              <Input
                id="title"
                placeholder="e.g., Q3 Marketing Review"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  clearError();
                }}
                className="bg-foreground/5 border-border"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="save-to">Save to</Label>
              <FolderPicker
                id="save-to"
                tree={folderTree}
                value={folderId}
                onChange={(id) => {
                  setChosenFolderId(id);
                  clearError();
                }}
                disabled={isSubmitting}
              />
            </div>

            <div className="space-y-2">
              <Label id="spoken-language">Spoken Language</Label>
              <p className="text-xs text-muted-foreground">
                Select the language being spoken for better accuracy.
              </p>
              {/* One row of equal cells, so that no language is left on a line of its own. */}
              <div role="group" aria-labelledby="spoken-language" className="!mt-3 grid auto-cols-fr grid-flow-col gap-1 rounded-lg border border-border p-1">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setChosenLanguage(lang.code)}
                    aria-pressed={language === lang.code}
                    className={cn(
                      "rounded-md border py-2 text-xs font-medium transition-all sm:text-sm",
                      language === lang.code
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-transparent text-foreground hover:border-primary/50"
                    )}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error !== null && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter className="pt-4 sm:gap-3">
            <Button type="button" variant="outline" className="sm:flex-1" onClick={close} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" className="sm:flex-1" busy={isSubmitting} busyLabel="Starting…" disabled={!complete}>
              <Mic className="w-4 h-4 mr-2" />
              Start Transcribing
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
