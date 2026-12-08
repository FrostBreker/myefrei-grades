import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function ProfileLoading() {
    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-3 md:px-4 max-w-4xl mx-auto space-y-6 animate-pulse">
                <div className="h-8 w-44 rounded bg-muted" />
                <Card>
                    <CardHeader className="flex flex-row items-center gap-4">
                        <div className="h-16 w-16 rounded-full bg-muted" />
                        <div className="space-y-2">
                            <div className="h-6 w-48 rounded bg-muted" />
                            <div className="h-4 w-64 rounded bg-muted" />
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="h-10 w-full rounded bg-muted" />
                        <div className="h-10 w-full rounded bg-muted" />
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
