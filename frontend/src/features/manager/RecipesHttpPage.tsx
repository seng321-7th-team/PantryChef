import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { InventoryService } from '../../api/inventoryService';
import type { MenuService } from '../../api/menuService';
import type { RecipesService } from '../../api/recipesService';
import type { Recipe } from '../../api/types';
import { StateMessage } from '../../components/StateMessage';
import { href, SUB_PAGES } from '../../navigation/routes';
import { EditRecipeDialog } from './EditRecipeDialog';
import { describeLoadError, type LoadErrorView } from './loadErrors';
import { useLoadedPage } from './useLoadedPage';

/** Recipes per page of `GET /recipes` (the contract allows 1–100). */
export const RECIPES_PAGE_SIZE = 50;
/** Versions per page of `GET /recipes/{menuItemId}/versions` (newest first). */
export const VERSIONS_PAGE_SIZE = 20;

const NEW_MENU_ITEM_PATH = SUB_PAGES.find((sub) => sub.view === 'new-menu-item')!.path;

const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'short', timeStyle: 'short' });
const plainNumber = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 3 });

function published(recipe: Recipe): string {
  const by = recipe.updatedBy ? ` by ${recipe.updatedBy.fullName}` : '';
  return `${dateTime.format(new Date(recipe.updatedAt))}${by}`;
}

/** First load failed: the error with Retry when trying again can help. */
function LoadFailure({ error, retry }: { error: LoadErrorView; retry: () => void }) {
  return (
    <StateMessage
      tone="error"
      title={error.title}
      detail={error.detail}
      code={error.code}
      action={
        error.retry ? (
          <button type="button" className="btn btn--primary" onClick={retry}>
            Retry
          </button>
        ) : undefined
      }
    />
  );
}

/** A later load failed: the last data stays, with a warning and Retry. */
function StaleWarning({ error, retry, what }: { error: LoadErrorView; retry: () => void; what: string }) {
  return (
    <div className="alert-banner" role="alert">
      <strong>{error.title}</strong>
      <span>
        {error.detail} The list shows the last {what} that were loaded.
        {error.code ? ` Code: ${error.code}.` : ''}
      </span>
      {error.retry ? (
        <button type="button" className="btn btn--outline-muted" onClick={retry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

/**
 * scr-06a in http mode: the current recipes of `GET /recipes`, the selected recipe from
 * `GET /recipes/{menuItemId}` and its versions from `GET /recipes/{menuItemId}/versions`. Edit recipe
 * publishes a new version with `PUT /recipes/{menuItemId}` when `inventory` is passed (the active
 * ingredients a line may use). New menu item opens its own page (scr-06c) when `menu` can create
 * items. The order of the list is the server's; the contract doesn't define one.
 */
export function RecipesHttpPage({ service, inventory, menu }: { service: RecipesService; inventory?: InventoryService; menu?: MenuService }) {
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const load = useCallback(
    (signal: AbortSignal) => service.listRecipes({ page, size: RECIPES_PAGE_SIZE }, { signal }),
    [service, page],
  );
  const list = useLoadedPage(load);
  const items = list.data?.items ?? [];
  const meta = list.data?.page;
  const error = list.error === null ? null : describeLoadError(list.error, 'recipes');
  const selected = items.find((recipe) => recipe.menuItemId === selectedId) ?? items[0] ?? null;

  let side: ReactNode;
  if (list.data === null && error !== null) {
    side = <LoadFailure error={error} retry={list.retry} />;
  } else if (list.data === null) {
    side = <StateMessage tone="neutral" title="Loading recipes…" />;
  } else if (items.length === 0) {
    side = <p className="muted panel__footnote">No recipes yet.</p>;
  } else {
    side = (
      <ul className="select-list">
        {items.map((recipe) => (
          <li key={recipe.menuItemId}>
            <button
              type="button"
              className="select-list__item"
              aria-pressed={recipe.menuItemId === selected?.menuItemId}
              onClick={() => setSelectedId(recipe.menuItemId)}
            >
              <span>{recipe.menuItemName}</span>
              <span className="tag">recipe v{recipe.version}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">Recipes</h1>
        </div>
        <div className="page__actions">
          {menu?.createMenuItem && inventory ? (
            <a className="btn btn--primary" href={href(NEW_MENU_ITEM_PATH)}>
              New menu item
            </a>
          ) : (
            <button type="button" className="btn btn--outline-quiet" disabled title="Not connected in this build">
              New menu item
            </button>
          )}
        </div>
      </div>

      {list.data !== null && error !== null ? <StaleWarning error={error} retry={list.retry} what="recipes" /> : null}

      <div className="split split--recipes">
        <section className="panel panel--flush split__side-left" aria-labelledby="menu-items" aria-busy={list.loading}>
          <h2 id="menu-items" className="panel__title panel__title--padded">
            Menu items
          </h2>
          {side}
          {meta && meta.totalPages > 1 ? (
            <div className="panel__footnote">
              <span>
                Page {meta.number} of {meta.totalPages}
              </span>{' '}
              <button
                type="button"
                className="btn btn--outline-muted"
                disabled={list.loading || meta.number <= 1}
                onClick={() => setPage(meta.number - 1)}
              >
                Previous
              </button>{' '}
              <button
                type="button"
                className="btn btn--outline-muted"
                disabled={list.loading || meta.number >= meta.totalPages}
                onClick={() => setPage(meta.number + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </section>

        <div className="split__main">
          {selected ? (
            <RecipeDetails
              key={selected.menuItemId}
              service={service}
              inventory={inventory}
              menuItemId={selected.menuItemId}
              onPublished={list.retry}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}

interface RecipeDetailsProps {
  service: RecipesService;
  inventory: InventoryService | undefined;
  menuItemId: string;
  /** After a publish (or an unclear one), so the list shows the current version numbers. */
  onPublished: () => void;
}

/** The selected menu item: its current recipe, Edit recipe and its version history. */
function RecipeDetails({ service, inventory, menuItemId, onPublished }: RecipeDetailsProps) {
  const loadRecipe = useCallback((signal: AbortSignal) => service.getRecipe(menuItemId, { signal }), [service, menuItemId]);
  const recipe = useLoadedPage(loadRecipe);
  const recipeError = recipe.error === null ? null : describeLoadError(recipe.error, 'this recipe');

  const [versionPage, setVersionPage] = useState(1);
  const loadVersions = useCallback(
    (signal: AbortSignal) => service.listRecipeVersions(menuItemId, { page: versionPage, size: VERSIONS_PAGE_SIZE }, { signal }),
    [service, menuItemId, versionPage],
  );
  const versions = useLoadedPage(loadVersions);
  const versionsError = versions.error === null ? null : describeLoadError(versions.error, 'the version history');
  const versionMeta = versions.data?.page;

  const [editOpen, setEditOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Focus goes back to Edit recipe whenever the dialog closes.
  useEffect(() => {
    if (wasOpen.current && !editOpen) editButtonRef.current?.focus();
    wasOpen.current = editOpen;
  }, [editOpen]);

  /** Reads the recipe, the newest versions and the list again. */
  function reload() {
    recipe.retry();
    setVersionPage(1);
    versions.retry();
    onPublished();
  }

  function handleSaved(saved: Recipe) {
    setEditOpen(false);
    setFeedback(`Version ${saved.version} published. New orders use it.`);
    reload();
  }

  let recipeBody: ReactNode;
  const current = recipe.data;
  if (current === null && recipeError !== null) {
    recipeBody = <LoadFailure error={recipeError} retry={recipe.retry} />;
  } else if (current === null) {
    recipeBody = <StateMessage tone="neutral" title="Loading the recipe…" />;
  } else {
    recipeBody = (
      <>
        <div className="panel__title-row panel__title-row--padded">
          <div>
            <h2 id="recipe-title" className="panel__title panel__title--large">
              {current.menuItemName} <span className="badge badge--ready">Current: v{current.version}</span>
            </h2>
            <p className="small muted">Last published {published(current)}</p>
          </div>
          <button
            ref={editButtonRef}
            type="button"
            className="btn btn--outline-quiet"
            disabled={!inventory}
            title={inventory ? undefined : 'Not connected in this build'}
            onClick={() => {
              setFeedback('');
              setEditOpen(true);
            }}
          >
            Edit recipe
          </button>
        </div>
        {recipeError !== null ? <StaleWarning error={recipeError} retry={recipe.retry} what="recipe lines" /> : null}
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Ingredient</th>
              <th scope="col">Unit</th>
              <th scope="col" className="num">
                Quantity per portion
              </th>
            </tr>
          </thead>
          <tbody>
            {current.lines.map((line) => (
              <tr key={line.ingredientId}>
                <th scope="row" className="table__plain">
                  {line.ingredientName}
                </th>
                <td className="muted">{line.unit}</td>
                <td className="num">
                  <strong>{plainNumber.format(line.quantity)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted panel__footnote">
          Each order reserves quantity per portion × ordered quantity of every ingredient in this recipe.
        </p>
      </>
    );
  }

  let versionsBody: ReactNode;
  if (versions.data === null && versionsError !== null) {
    versionsBody = <LoadFailure error={versionsError} retry={versions.retry} />;
  } else if (versions.data === null) {
    versionsBody = <StateMessage tone="neutral" title="Loading the version history…" />;
  } else if (versions.data.items.length === 0) {
    versionsBody = <p className="muted">No versions yet.</p>;
  } else {
    versionsBody = (
      <ul className="row-list">
        {versions.data.items.map((version) => (
          <li key={version.version} className="row-list__row">
            <strong>v{version.version}</strong>
            <span className="muted">{published(version)}</span>
            <span className="row-list__grow">
              {version.current ? 'Used by new orders' : `Kept by existing orders created with v${version.version}`}
            </span>
            {version.current ? <span className="badge badge--ready">Current</span> : null}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      {/* Always present, so screen readers announce new text politely. Empty until a publish succeeds. */}
      <p className="page-feedback" aria-live="polite" aria-atomic="true">
        {feedback}
      </p>
      {editOpen && current !== null && inventory ? (
        // Mounted per opening, so the form starts with the current lines. It stays mounted while the
        // recipe is read again after an unclear answer, so its notice and the edited lines stay.
        <EditRecipeDialog
          open
          recipe={current}
          service={service}
          inventory={inventory}
          onOpenChange={setEditOpen}
          onSaved={handleSaved}
          onUncertain={reload}
        />
      ) : null}
      <section className="panel panel--flush" aria-label="Recipe" aria-busy={recipe.loading}>
        {recipeBody}
      </section>
      <section className="panel" aria-labelledby="version-history" aria-busy={versions.loading}>
        <h2 id="version-history" className="panel__title">
          Version history
        </h2>
        {versions.data !== null && versionsError !== null ? (
          <StaleWarning error={versionsError} retry={versions.retry} what="versions" />
        ) : null}
        {versionsBody}
        {versionMeta && versionMeta.totalPages > 1 ? (
          <div className="panel__footnote">
            <span>
              Page {versionMeta.number} of {versionMeta.totalPages}
            </span>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={versions.loading || versionMeta.number <= 1}
              onClick={() => setVersionPage(versionMeta.number - 1)}
            >
              Newer
            </button>{' '}
            <button
              type="button"
              className="btn btn--outline-muted"
              disabled={versions.loading || versionMeta.number >= versionMeta.totalPages}
              onClick={() => setVersionPage(versionMeta.number + 1)}
            >
              Older
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
