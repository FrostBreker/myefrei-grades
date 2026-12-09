"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useSession, signIn, signOut} from "next-auth/react";
import {useTheme} from "next-themes";
import {Fragment, useState, useEffect} from "react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import {Button} from "@/components/ui/button";
import {
    GraduationCap,
    Home,
    FileText,
    BarChart3,
    Menu,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Users,
    History,
    Trophy,
    Globe,
    Sun,
    Moon,
    LogOut,
} from "lucide-react";
import {useGovernanceAccess} from "@lib/hooks/useGovernanceAccess";

interface UserProfile {
    firstName?: string;
    lastName?: string;
}

function Navbar() {
    const pathname = usePathname();
    const {data: session, status} = useSession();
    const {resolvedTheme, setTheme} = useTheme();
    const governance = useGovernanceAccess();
    const isAdmin = governance.isAdmin;
    const user = session?.user;
    const [isOpen, setIsOpen] = useState(false);
    const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

    const isRouteActive = (href: string) => {
        if (!pathname) return false;
        if (href === "/") return pathname === "/";
        return pathname === href || pathname.startsWith(`${href}/`);
    };

    const toggleTheme = () => {
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
    };

    // Fetch user profile to get firstName and lastName
    useEffect(() => {
        if (user?.email) {
            fetch("/api/user/profile")
                .then(res => res.json())
                .then(data => {
                    if (data.firstName && data.lastName) {
                        setUserProfile({firstName: data.firstName, lastName: data.lastName});
                    }
                })
                .catch(err => console.error("Error fetching profile:", err));
        }
    }, [user?.email]);

    // Get display name: firstName + lastName if available, if not --> google name otherwise email prefix
    const getDisplayName = () => {
        if (userProfile?.firstName && userProfile?.lastName) {
            return `${userProfile.firstName} ${userProfile.lastName}`;
        } else if (user?.name) {
            return user.name;
        }
        return user?.email?.split("@")[0] || "";
    };

    // Get user initials for avatar fallback
    const getUserInitials = (email?: string | null) => {
        if (userProfile?.firstName && userProfile?.lastName) {
            return `${userProfile.firstName.charAt(0)}${userProfile.lastName.charAt(0)}`.toUpperCase();
        } else if (user?.name) {
            const names = user.name.split(" ");
            if (names.length >= 2) {
                return (names[0].charAt(0) + names[1].charAt(0)).toUpperCase();
            } else if (names.length === 1) {
                return names[0].charAt(0).toUpperCase();
            }
        }
        if (!email) return "U";
        return email.charAt(0).toUpperCase();
    };

    const navigationLinks = [
        {href: "/", label: "Accueil", icon: Home, badge: 0},
        ...(user
            ? [
                  {href: "/grades", label: "Notes", icon: FileText, badge: 0},
                  {href: "/statistics", label: "Statistiques", icon: BarChart3, badge: 0},
                  {href: "/mobility", label: "Mobilité", icon: Globe, badge: 0},
              ]
            : []),
        ...(governance.hasAnyGovernanceRole
            ? [
                  {
                      href: "/delegates",
                      label: "Délégué",
                      icon: ShieldCheck,
                      badge: governance.openReportsCount,
                  },
              ]
            : []),
    ];

    return (
        <nav className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
            <div className="flex h-16 items-center justify-between px-4">
                {/* Left - Logo and Title */}
                <div className="flex items-center gap-2">
                    <GraduationCap className="h-6 w-6 text-primary"/>
                    <Link href="/" className="flex items-center space-x-2">
                        <span className="text-xl font-bold">MyEFREI Grades</span>
                    </Link>
                </div>

                {/* Center - Navigation Links (Desktop) */}
                <div className="hidden md:flex items-center gap-6">
                    {navigationLinks.map((link) => {
                        const Icon = link.icon;
                        const active = isRouteActive(link.href);
                        return (
                            <Link
                                key={link.href}
                                href={link.href}
                                aria-current={active ? "page" : undefined}
                                className={`flex items-center gap-2 text-sm font-medium transition-colors hover:text-primary ${
                                    active
                                        ? "text-primary font-semibold"
                                        : "text-muted-foreground"
                                }`}
                            >
                                <Icon className="h-4 w-4"/>
                                {link.label}
                                {link.badge > 0 && (
                                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                                        {link.badge}
                                    </span>
                                )}
                            </Link>
                        );
                    })}
                </div>

                {/* Right - Theme toggle, User Dropdown Menu and Mobile Menu */}
                <div className="flex items-center gap-2">
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={toggleTheme}
                        className="h-9 w-9 cursor-pointer"
                        title="Changer le thème (clair / sombre)"
                        aria-label="Changer le thème"
                    >
                        <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0"/>
                        <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100"/>
                        <span className="sr-only">Changer le thème</span>
                    </Button>
                    {/* Mobile Menu Button */}
                    <Sheet open={isOpen} onOpenChange={setIsOpen}>
                        <SheetTrigger asChild className="md:hidden">
                            <Button variant="ghost" size="icon">
                                <Menu className="h-5 w-5"/>
                                <span className="sr-only">Toggle menu</span>
                            </Button>
                        </SheetTrigger>
                        <SheetContent side="right" className="w-75 sm:w-100">
                            <SheetHeader>
                                <SheetTitle className="flex items-center gap-2">
                                    <GraduationCap className="h-5 w-5 text-primary"/>
                                    Navigation
                                </SheetTitle>
                            </SheetHeader>
                            <div className="mt-6 flex flex-col gap-4">
                                {/* User info in mobile menu */}
                                {status === "loading" && (
                                    <div className="flex items-center gap-3 pb-4 border-b">
                                        <div className="h-12 w-12 rounded-full bg-muted animate-pulse"/>
                                        <div className="flex flex-col gap-2">
                                            <div className="h-4 w-24 bg-muted animate-pulse rounded"/>
                                            <div className="h-3 w-32 bg-muted animate-pulse rounded"/>
                                        </div>
                                    </div>
                                )}
                                {user && (
                                    <div className="flex items-center gap-3 pb-4 border-b">
                                        <Avatar className="h-12 w-12">
                                            <AvatarImage src={user.image || ""} alt={user.email || "User"}/>
                                            <AvatarFallback className="bg-primary text-primary-foreground">
                                                {getUserInitials(user.email)}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="flex flex-col">
                                            <p className="text-sm font-medium">
                                                {getDisplayName()}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {user.email}
                                            </p>
                                        </div>
                                    </div>
                                )}

                                {/* Navigation Links */}
                                {navigationLinks.map((link) => {
                                    const Icon = link.icon;
                                    const active = isRouteActive(link.href);
                                    return (
                                        <Link
                                            key={link.href}
                                            href={link.href}
                                            onClick={() => setIsOpen(false)}
                                            aria-current={active ? "page" : undefined}
                                            className={`flex items-center gap-3 text-base font-medium transition-colors hover:text-primary p-2 rounded-md hover:bg-accent ${
                                                active ? "bg-accent text-primary font-semibold" : ""
                                            }`}
                                        >
                                            <Icon className="h-5 w-5"/>
                                            <span>{link.label}</span>
                                            {link.badge > 0 && (
                                                <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">
                                                    {link.badge}
                                                </span>
                                            )}
                                        </Link>
                                    );
                                })}
                                <Link
                                    key={"/changelogs"}
                                    href={"/changelogs"}
                                    onClick={() => setIsOpen(false)}
                                    aria-current={isRouteActive("/changelogs") ? "page" : undefined}
                                    className={`flex items-center gap-3 text-base font-medium transition-colors hover:text-primary p-2 rounded-md hover:bg-accent ${
                                        isRouteActive("/changelogs") ? "bg-accent text-primary font-semibold" : ""
                                    }`}
                                >
                                    <History className="h-5 w-5"/>
                                    Changelogs
                                </Link>

                                {/* User menu items */}
                                {user && (
                                    <Fragment>
                                        <div className="flex flex-col gap-2">
                                            {isAdmin && (
                                                <Fragment>
                                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 pt-2">
                                                        Administration
                                                    </p>
                                                    <Link
                                                        href="/admin/governance"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <ShieldCheck className="h-5 w-5"/>
                                                        Gouvernance & Requêtes
                                                        {governance.pendingRequestsCount > 0 && (
                                                            <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">
                                                                {governance.pendingRequestsCount}
                                                            </span>
                                                        )}
                                                    </Link>
                                                    <Link
                                                        href="/admin/users"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <Users className="h-5 w-5"/>
                                                        Utilisateurs
                                                    </Link>
                                                    <Link
                                                        href="/admin/year-templates"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <Shield className="h-5 w-5"/>
                                                        Templates d&apos;année
                                                    </Link>
                                                    <Link
                                                        href="/admin/official-rankings"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <Trophy className="h-5 w-5"/>
                                                        Classements officiels
                                                    </Link>
                                                    <Link
                                                        href="/admin/ranking-moderation"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <ShieldAlert className="h-5 w-5"/>
                                                        Modération classements
                                                    </Link>
                                                    <Link
                                                        href="/admin/mobility"
                                                        onClick={() => setIsOpen(false)}
                                                        className="flex items-center gap-3 text-base font-medium transition-colors text-primary hover:text-primary/80 p-2 rounded-md hover:bg-accent"
                                                    >
                                                        <Globe className="h-5 w-5"/>
                                                        Mobilité (Quotas)
                                                    </Link>
                                                    <div className="h-px bg-border my-2"/>
                                                </Fragment>
                                            )}
                                            <Link
                                                href="/profile"
                                                onClick={() => setIsOpen(false)}
                                                className="flex items-center gap-3 text-base font-medium transition-colors hover:text-primary p-2 rounded-md hover:bg-accent"
                                            >
                                                Profil
                                            </Link>
                                            <Link
                                                href="/settings"
                                                onClick={() => setIsOpen(false)}
                                                className="flex items-center gap-3 text-base font-medium transition-colors hover:text-primary p-2 rounded-md hover:bg-accent"
                                            >
                                                Paramètres
                                            </Link>
                                            <button
                                                onClick={() => {
                                                    setIsOpen(false);
                                                    signOut();
                                                }}
                                                className="w-full flex items-center gap-3 text-base font-medium transition-colors text-red-600 hover:text-red-700 p-2 rounded-md hover:bg-accent text-left"
                                            >
                                                Se déconnecter
                                            </button>
                                        </div>
                                    </Fragment>
                                )}

                                {!user && status !== "loading" && (
                                    <Button
                                        onClick={() => {
                                            setIsOpen(false);
                                            signIn("google");
                                        }}
                                        className="flex items-center gap-3 text-base font-medium transition-colors hover:text-primary"
                                    >
                                        Se connecter avec Google
                                    </Button>
                                )}
                            </div>
                        </SheetContent>
                    </Sheet>

                    {/* Desktop User Dropdown */}
                    <div className="hidden md:flex items-center gap-2">
                        <Link href="/changelogs">
                            <Button variant="ghost" size="icon" className="h-9 w-9 cursor-pointer" title="Changelogs">
                                <History className="h-5 w-5"/>
                                <span className="sr-only">Changelogs</span>
                            </Button>
                        </Link>
                        {status === "loading" ? (
                            <div className="flex items-center gap-2">
                                <div className="h-9 w-9 rounded-full bg-muted animate-pulse"/>
                                <div className="hidden lg:block h-4 w-20 bg-muted animate-pulse rounded"/>
                            </div>
                        ) : user ? (
                            <DropdownMenu>
                                <DropdownMenuTrigger className="hidden md:flex items-center gap-2 rounded-full focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 cursor-pointer">
                                    <Avatar className="h-9 w-9">
                                        <AvatarImage src={user.image || ""} alt={user.email || "User"}/>
                                        <AvatarFallback className="bg-primary text-primary-foreground">
                                            {getUserInitials(user.email)}
                                        </AvatarFallback>
                                    </Avatar>
                                    <span className="hidden lg:block text-sm font-medium">
                                    {getDisplayName()}
                                </span>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                    <DropdownMenuLabel>
                                        <div className="flex flex-col space-y-1">
                                            <p className="text-sm font-medium leading-none">
                                                {getDisplayName()}
                                            </p>
                                            <p className="text-xs leading-none text-muted-foreground">
                                                {user.email}
                                            </p>
                                        </div>
                                    </DropdownMenuLabel>
                                    <DropdownMenuSeparator/>
                                    {isAdmin && (
                                        <>
                                            <DropdownMenuLabel className="text-xs text-muted-foreground">
                                                Administration
                                            </DropdownMenuLabel>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/governance" className="flex items-center justify-between gap-2">
                                                    <span className="flex items-center gap-2">
                                                        <ShieldCheck className="h-4 w-4"/>
                                                        Gouvernance & Requêtes
                                                    </span>
                                                    {governance.pendingRequestsCount > 0 && (
                                                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                                                            {governance.pendingRequestsCount}
                                                        </span>
                                                    )}
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/users" className="flex items-center gap-2">
                                                    <Users className="h-4 w-4"/>
                                                    Utilisateurs
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/year-templates" className="flex items-center gap-2">
                                                    <Shield className="h-4 w-4"/>
                                                    Templates d&apos;année
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/official-rankings" className="flex items-center gap-2">
                                                    <Trophy className="h-4 w-4"/>
                                                    Classements officiels
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/ranking-moderation" className="flex items-center gap-2">
                                                    <ShieldAlert className="h-4 w-4"/>
                                                    Modération classements
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem asChild className="cursor-pointer">
                                                <Link href="/admin/mobility" className="flex items-center gap-2">
                                                    <Globe className="h-4 w-4"/>
                                                    Mobilité (Quotas)
                                                </Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuSeparator/>
                                        </>
                                    )}
                                    <DropdownMenuItem asChild className="cursor-pointer">
                                        <Link href="/profile">Profil</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem asChild className="cursor-pointer">
                                        <Link href="/settings">Paramètres</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator/>
                                    <DropdownMenuItem
                                        onClick={() => signOut()}
                                        className="text-red-600 focus:text-red-600 cursor-pointer flex items-center gap-2"
                                    >
                                        <LogOut className="h-4 w-4"/>
                                        Se déconnecter
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        ) : (
                            <Button
                                onClick={() => signIn("google")}
                                className="hidden md:inline-block text-sm font-medium transition-colors cursor-pointer"
                            >
                                Se connecter avec Google
                            </Button>
                        )}
                    </div>
                </div>
            </div>
        </nav>
    );
}

export default Navbar;