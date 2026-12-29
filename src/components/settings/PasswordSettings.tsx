import type { Ref } from "react";
import { StatusLines } from "@/components/settings/SaveStatus";
import { SettingsRow } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";

interface PasswordSettingsProps {
  /** What an account without a password signs in with, such as "Google". Null if it has a password. */
  signsInWith: string | null;
  /** How the last thing asked for went; empty strings say nothing. */
  status: { progress: string; error: string };
  changeButtonRef: Ref<HTMLButtonElement>;
  onChange: () => void;
  onForgot: () => void;
}

/** The Password row of the account section. */
export function PasswordSettings({ signsInWith, status, changeButtonRef, onChange, onForgot }: PasswordSettingsProps) {
  return (
    <div role="group" aria-label="Password" className="pt-4">
      {signsInWith === null ? (
        <>
          {/* Its own box, so the row keeps no space for a neighbour while there is nothing to say. */}
          <div>
            <SettingsRow title="Password" description="The password you sign in with.">
              {/* Never disabled: a button that disables itself drops the keyboard's focus. */}
              <Button variant="link" className="px-2" onClick={onForgot}>
                Forgot password?
              </Button>
              <Button ref={changeButtonRef} variant="outline" onClick={onChange}>
                Change password
              </Button>
            </SettingsRow>
          </div>
          <StatusLines {...status} />
        </>
      ) : (
        <SettingsRow title="Password" description={`You sign in with ${signsInWith}, so there is no password here.`} />
      )}
    </div>
  );
}
