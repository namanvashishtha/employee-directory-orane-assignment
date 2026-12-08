import { Compass } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useDocumentTitle } from '@/lib/use-document-title';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <Card>
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="The page you are looking for does not exist."
        action={
          <Button asChild variant="outline">
            <Link to="/employees">Go to employees</Link>
          </Button>
        }
      />
    </Card>
  );
}

/** Last-resort boundary for unexpected render errors. */
export function RouteErrorPage() {
  return (
    <div className="mx-auto max-w-xl px-6 py-16">
      <Card>
        <ErrorState
          message="An unexpected error occurred while showing this page."
          onRetry={() => window.location.reload()}
        />
      </Card>
    </div>
  );
}
