import { createBrowserRouter, Link } from "react-router-dom";
import { UploadPage } from "../features/upload/UploadPage";
import { JobPage } from "../features/jobs/JobPage";

function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-600">
        The page you requested does not exist.
      </p>
      <Link
        to="/"
        className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
      >
        Go to upload
      </Link>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <UploadPage />,
  },
  {
    path: "/jobs/:jobId",
    element: <JobPage />,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);
