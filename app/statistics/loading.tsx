import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function StatisticsLoading() {
    return (
        <div className="min-h-screen bg-background py-4 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto space-y-6 animate-pulse">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                        <div className="h-9 w-48 rounded bg-muted" />
                        <div className="h-4 w-72 rounded bg-muted" />
                    </div>
                    <div className="h-10 w-72 rounded bg-muted" />
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Card key={i}>
                            <CardHeader className="pb-2">
                                <div className="h-4 w-24 rounded bg-muted" />
                            </CardHeader>
                            <CardContent className="space-y-2">
                                <div className="h-8 w-20 rounded bg-muted" />
                                <div className="h-3 w-32 rounded bg-muted" />
                            </CardContent>
                        </Card>
                    ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <Card className="lg:col-span-2">
                        <CardContent className="p-6">
                            <div className="h-72 w-full rounded bg-muted" />
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-6 space-y-3">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <div key={i} className="h-10 w-full rounded bg-muted" />
                            ))}
                        </CardContent>
                    </Card>
                </div>
            </div>
        </div>
    );
}
