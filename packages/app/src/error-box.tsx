import { ErrorIcon } from './icons.tsx';

/**
 * What stands in place of something the page cannot show, such as a component with attributes its schema rejects:
 * a Thai title for the reader, the English message that core or kb check gives, and where the problem is, when it has a place.
 */
export function ErrorBox({ title, message, where }: { title: string; message: string; where?: string }) {
  return (
    <div className="error-box" role="alert">
      <p className="error-title"><ErrorIcon />{title}</p>
      <p className="error-message">{message}</p>
      {where !== undefined && <p className="error-where">{where}</p>}
    </div>
  );
}
