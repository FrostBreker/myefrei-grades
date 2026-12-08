import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function SettingsLoading() {
    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-3 md:px-4 max-w-4xl mx-auto space-y-6 animate-pulse">
                <div className="h-8 w-44 rounded bg-muted" />
                {Array.from({ length: 3 }).map((_, i) => (
                    <Card key={i}>
                        <CardHeader>
                            <div className="h-5 w-48 rounded bg-muted" />
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="h-10 w-full rounded bg-muted" />
                            <div className="h-10 w-full rounded bg-muted" />
                        </CardContent>
                    </Card>
                ))}
            </div>
        </div>
    );
}
