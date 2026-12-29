/** Switches for parts of the app, read on the server, from the environment. */

/** Whether settings shows the plan section: `enable_plan=TRUE`. */
export const isPlanEnabled = (value: string | undefined) => value?.trim().toLowerCase() === "true";

/** Whether people can sign in with Apple, which has to be set up in Supabase first: `enable_apple_sign_in=TRUE`. */
export const isAppleSignInEnabled = (value: string | undefined) => value?.trim().toLowerCase() === "true";

/**
 * Turns off choosing lectures by the question, and the indexing it needs, so the
 * chat sends the newest lectures and nothing is embedded: `disable_lecture_routing=TRUE`.
 */
export const isLectureRoutingDisabled = (value: string | undefined) => value?.trim().toLowerCase() === "true";
