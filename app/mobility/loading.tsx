import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function MobilityLoading() {
    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto space-y-6 animate-pulse">
                <div className="space-y-2">
                    <div className="h-8 w-64 rounded bg-muted" />
                    <div className="h-4 w-96 max-w-full rounded bg-muted" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {Array.from({ length: 3 }).map((_, i) => (
                        <Card key={i}>
                            <CardHeader className="pb-2">
                                <div className="h-4 w-28 rounded bg-muted" />
                            </CardHeader>
                            <CardContent>
                                <div className="h-8 w-20 rounded bg-muted" />
                            </CardContent>
                        </Card>
                    ))}
                </div>
                <Card>
                    <CardContent className="p-6 space-y-3">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <div key={i} className="h-16 w-full rounded bg-muted" />
                        ))}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
