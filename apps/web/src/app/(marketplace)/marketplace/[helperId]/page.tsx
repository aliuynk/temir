import { notFound } from 'next/navigation';
import { HelperDetails } from '../../../../features/marketplace/components/helper-details';
import { getMarketplaceHelper } from '../../../../features/marketplace/data/mock-marketplace';

interface PageProps {
    params: {
        helperId: string;
    };
}

export default async function HelperPage({ params }: PageProps) {
    const helper = await getMarketplaceHelper(params.helperId);

    if (!helper) {
        notFound();
    }

    return <HelperDetails helper={helper} />;
}
