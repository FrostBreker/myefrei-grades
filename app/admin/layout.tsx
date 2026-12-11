import {ReactNode} from "react";
import Link from "next/link";
import {redirect} from "next/navigation";
import {getServerSession} from "next-auth";
import {authOptions} from "@api/auth/[...nextauth]/route";
import {isAdmin} from "@lib/user/checkAdmin";
import {Globe, Mail, Shield, ShieldAlert, ShieldCheck, Trophy, Users} from "lucide-react";

const ADMIN_NAV_LINKS = [
    {href: "/admin/governance", label: "Gouvernance", icon: ShieldCheck},
    {href: "/admin/users", label: "Utilisateurs", icon: Users},
    {href: "/admin/emails", label: "Emails", icon: Mail},
    {href: "/admin/year-templates", label: "Templates", icon: Shield},
    {href: "/admin/official-rankings", label: "Classements officiels", icon: Trophy},
    {href: "/admin/ranking-moderation", label: "Modération", icon: ShieldAlert},
    {href: "/admin/mobility", label: "Mobilité", icon: Globe},
];

export default async function AdminLayout({children}: { children: ReactNode }) {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
        redirect("/");
    }

    const userIsAdmin = await isAdmin();
    if (!userIsAdmin) {
        redirect("/grades");
    }

    return (
        <div className="min-h-screen flex flex-col">
            <div className="sticky top-16 z-40 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
                <div className="max-w-7xl mx-auto px-4">
                    <nav
                        aria-label="Navigation administration"
                        className="flex items-center gap-1 overflow-x-auto py-2 no-scrollbar"
                    >
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pr-3 border-r mr-2 shrink-0">
                            Admin
                        </span>
                        {ADMIN_NAV_LINKS.map((item) => {
                            const Icon = item.icon;
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors whitespace-nowrap shrink-0"
                                >
                                    <Icon className="h-3.5 w-3.5 text-primary"/>
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>
                </div>
            </div>
            <div className="flex-1">{children}</div>
        </div>
    );
}
