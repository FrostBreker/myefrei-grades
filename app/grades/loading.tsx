import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function GradesLoading() {
    return (
        <div className="min-h-screen bg-background py-6 md:py-8">
            <div className="px-3 md:px-4 max-w-7xl mx-auto space-y-6 animate-pulse">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                        <div className="h-8 w-44 rounded bg-muted" />
                        <div className="h-4 w-72 rounded bg-muted" />
                    </div>
                    <div className="h-10 w-64 rounded bg-muted" />
                </div>

                <Card>
                    <CardHeader className="pb-3">
                        <div className="h-5 w-52 rounded bg-muted" />
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <div key={i} className="h-16 rounded-lg bg-muted" />
                        ))}
                    </CardContent>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {Array.from({ length: 2 }).map((_, i) => (
                        <Card key={i}>
                            <CardHeader>
                                <div className="h-6 w-36 rounded bg-muted" />
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <div className="h-12 w-full rounded bg-muted" />
                                <div className="h-12 w-full rounded bg-muted" />
                                <div className="h-10 w-full rounded bg-muted" />
                            </CardContent>
                        </Card>
                    ))}
                </div>
            </div>
        </div>
    );
}
