import Image from "next/image";
import logo from "@/assets/icons/crab-logo/logo.svg";
import { cn } from "@/lib/utils";

const SIZES = {
  /** Sidebar, mobile top bar and landing page. */
  default: { icon: "size-10", name: "text-xl text-foreground" },
  /** Header of the legal pages. */
  header: { icon: "size-9", name: "text-xl text-primary" },
};

/** The app's logo and name. Each set in assets/icons has its own favicon, chosen in app/layout.tsx. */
export function Brand({ size = "default", nameOnly }: { size?: keyof typeof SIZES; nameOnly?: boolean }) {
  const { icon, name } = SIZES[size];
  return (
    <div className="flex items-center gap-2">
      {!nameOnly && <Image src={logo} alt="" priority className={icon} />}
      <span className={cn("font-bold", name)}>Crab.ai</span>
    </div>
  );
}
