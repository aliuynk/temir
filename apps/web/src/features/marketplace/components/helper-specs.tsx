import {
    Badge,
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow
} from '@ac/ui';
import type { MarketplaceHelper } from '../types';

interface HelperSpecsProps {
    helper: MarketplaceHelper;
}

export function HelperSpecs({ helper }: HelperSpecsProps) {
    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Inputs</CardTitle>
                    <CardDescription>
                        Data required to run this helper.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {helper.manifest.inputs.length > 0 ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Name</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Description</TableHead>
                                    <TableHead>Required</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {helper.manifest.inputs.map((input) => (
                                    <TableRow key={input.name}>
                                        <TableCell className="font-mono">{input.name}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline">{input.type}</Badge>
                                        </TableCell>
                                        <TableCell>{input.description}</TableCell>
                                        <TableCell>
                                            {input.required ? (
                                                <Badge variant="default" className="bg-red-500/10 text-red-500 hover:bg-red-500/20 border-red-500/20">Required</Badge>
                                            ) : (
                                                <span className="text-muted-foreground">Optional</span>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <div className="text-sm text-muted-foreground">No inputs defined.</div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Outputs</CardTitle>
                    <CardDescription>
                        Data returned by this helper.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {helper.manifest.outputs.length > 0 ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Name</TableHead>
                                    <TableHead>Type</TableHead>
                                    <TableHead>Description</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {helper.manifest.outputs.map((output) => (
                                    <TableRow key={output.name}>
                                        <TableCell className="font-mono">{output.name}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline">{output.type}</Badge>
                                        </TableCell>
                                        <TableCell>{output.description}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <div className="text-sm text-muted-foreground">No outputs defined.</div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Permissions</CardTitle>
                    <CardDescription>
                        Capabilities and scopes required by this helper.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <pre className="bg-muted p-4 rounded-lg text-xs font-mono overflow-auto">
                        {JSON.stringify(helper.manifest.permissions, null, 2)}
                    </pre>
                </CardContent>
            </Card>
        </div>
    );
}
