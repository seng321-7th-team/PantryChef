import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { InventoryService } from '../../api/inventoryService';
import type { RecipesService } from '../../api/recipesService';
import type { Recipe } from '../../api/types';
import { Banner } from '../../components/Banner';
import { describeLoadError } from './loadErrors';
import {
  describeRecipeSaveFailure,
  firstInvalidRecipeField,
  hasErrors,
  INGREDIENT_NOT_ACTIVE,
  loadIngredientChoices,
  newRowKey,
  rowsFromRecipe,
  toRecipeInput,
  validateRecipeRows,
  type IngredientChoice,
  type RecipeFormErrors,
  type RecipeRow,
  type RowErrors,
} from './recipeForm';
import { useLoadedPage } from './useLoadedPage';

interface EditRecipeDialogProps {
  open: boolean;
  /** The current version; the form starts with its lines. */
  recipe: Recipe;
  service: RecipesService;
  /** Source of the active ingredients a line may use (`GET /inventory?active=true`). */
  inventory: InventoryService;
  /** Called with `false` when the dialog closes (Cancel, Escape or a successful save). */
  onOpenChange: (open: boolean) => void;
  /** Called with the published version. */
  onSaved: (recipe: Recipe) => void;
  /** Called when the answer was unclear, so the screen reloads the recipe and its versions. */
  onUncertain: () => void;
}

/**
 * scr-06b-recipes-edit-dialog: Edit recipe, which publishes a new version with
 * `PUT /recipes/{menuItemId}`. A native modal `<dialog>` like New ingredient: while the request runs
 * the fields are read-only, Cancel and Escape do nothing and a second submit is ignored; the lines
 * stay after an error. Only new orders use the new version.
 */
export function EditRecipeDialog({ open, recipe, service, inventory, onOpenChange, onSaved, onUncertain }: EditRecipeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstFieldRef = useRef<HTMLSelectElement | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const id = useId();

  const [rows, setRows] = useState<RecipeRow[]>(() => rowsFromRecipe(recipe));
  const [errors, setErrors] = useState<RecipeFormErrors>({ rows: {} });
  const [notice, setNotice] = useState<{ title: string; detail: string; code?: string | undefined } | null>(null);
  const [checkInactive, setCheckInactive] = useState(false);
  const [pending, setPending] = useState(false);

  const loadChoices = useCallback(
    (signal: AbortSignal) => loadIngredientChoices(inventory, { signal }),
    [inventory],
  );
  const choicesLoad = useLoadedPage(open ? loadChoices : null);
  const choices = useMemo(() => choicesLoad.data ?? [], [choicesLoad.data]);
  const choicesError = choicesLoad.error === null ? null : describeLoadError(choicesLoad.error, 'the ingredients');

  // Names and units of the lines that are already in the recipe, also inactive ones.
  const known = useMemo(() => {
    const map = new Map<string, IngredientChoice>();
    for (const line of recipe.lines) map.set(line.ingredientId, { id: line.ingredientId, name: line.ingredientName, unit: line.unit });
    for (const choice of choices) map.set(choice.id, choice);
    return map;
  }, [recipe, choices]);
  const active = useMemo(() => new Set(choices.map((choice) => choice.id)), [choices]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      firstFieldRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function reset() {
    setRows(rowsFromRecipe(recipe));
    setErrors({ rows: {} });
    setNotice(null);
    setCheckInactive(false);
  }

  function updateRow(index: number, change: Partial<RecipeRow>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...change } : row)));
    setErrors((current) => {
      if (current.rows[index] === undefined) return current;
      const next = { ...current, rows: { ...current.rows } };
      delete next.rows[index];
      return next;
    });
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
    // Row errors are by index, so they no longer fit after a removal.
    setErrors({ rows: {} });
  }

  function addRow() {
    setRows((current) => [...current, { key: newRowKey(), ingredientId: '', quantity: '' }]);
    setErrors((current) => ({ rows: current.rows }));
  }

  /** The client's errors plus, after `INGREDIENT_INACTIVE`, lines whose ingredient isn't active now. */
  function rowError(index: number, row: RecipeRow): RowErrors {
    const own = errors.rows[index] ?? {};
    if (checkInactive && choicesLoad.data !== null && row.ingredientId !== '' && !active.has(row.ingredientId) && own.ingredient === undefined) {
      return { ...own, ingredient: INGREDIENT_NOT_ACTIVE };
    }
    return own;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setNotice(null);
    const found = validateRecipeRows(
      rows,
      choicesLoad.data !== null && !choicesLoad.loading && choicesLoad.error === null
        ? { activeIngredientIds: active }
        : {},
    );
    if (hasErrors(found)) {
      setErrors(found);
      const first = firstInvalidRecipeField(found);
      if (first?.field === 'form') {
        dialogRef.current
          ?.querySelector<HTMLButtonElement>('[data-add-recipe-ingredient]')
          ?.focus();
      } else if (first) {
        const row = rows[first.rowIndex];
        if (row) {
          const fieldId = `${id}-${row.key}-${first.field}`;
          document.getElementById(fieldId)?.focus();
        }
      }
      return;
    }
    setErrors({ rows: {} });
    setCheckInactive(false);
    pendingRef.current = true;
    setPending(true);
    try {
      const saved = await service.replaceRecipe(recipe.menuItemId, toRecipeInput(rows));
      pendingRef.current = false;
      setPending(false);
      onSaved(saved);
    } catch (error) {
      pendingRef.current = false;
      setPending(false);
      const failure = describeRecipeSaveFailure(error);
      setErrors(failure.errors);
      setNotice(failure.notice ?? null);
      if (failure.inactive) {
        setCheckInactive(true);
        choicesLoad.retry();
      }
      if (failure.uncertain) onUncertain();
      submitRef.current?.focus();
      // A browser may close a modal dialog on a repeated Escape even while the request runs.
      if (!dialogRef.current?.open) onOpenChange(true);
    }
  }

  const nextVersion = recipe.version + 1;
  const used = new Set(rows.map((row) => row.ingredientId));

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-subtitle`}
      onCancel={(event) => {
        if (pendingRef.current) event.preventDefault();
      }}
      onClose={() => {
        if (!pendingRef.current) reset();
        onOpenChange(false);
      }}
    >
      <form className="dialog__form" noValidate aria-busy={pending} onSubmit={(event) => void handleSubmit(event)}>
        <h2 id={`${id}-title`} className="dialog__title">
          Edit recipe · {recipe.menuItemName}
        </h2>
        <p id={`${id}-subtitle`} className="dialog__subtitle">
          Publishes version {nextVersion}. Only new orders use it; existing orders keep version {recipe.version} or older.
        </p>

        {notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null}
        {choicesError ? (
          <Banner role="alert" title={choicesError.title} detail={choicesError.detail} code={choicesError.code}>
            {choicesError.retry ? (
              <button type="button" className="btn btn--outline-muted" onClick={choicesLoad.retry}>
                Retry
              </button>
            ) : null}
          </Banner>
        ) : null}
        {errors.form ? (
          <p id={`${id}-form-error`} className="field__error" role="alert">
            {errors.form}
          </p>
        ) : null}

        <ul className="recipe-edit__lines" aria-label="Recipe lines">
          {rows.map((row, index) => {
            const rowErrors = rowError(index, row);
            const ingredient = known.get(row.ingredientId);
            const fieldId = `${id}-${row.key}`;
            const options = [
              ...(ingredient && !active.has(ingredient.id) ? [{ ...ingredient, inactive: true }] : []),
              ...choices.filter((choice) => choice.id === row.ingredientId || !used.has(choice.id)).map((choice) => ({ ...choice, inactive: false })),
            ];
            return (
              <li key={row.key} className="recipe-edit__line">
                <div className="field">
                  <label className="field__label" htmlFor={`${fieldId}-ingredient`}>
                    Ingredient {index + 1}
                  </label>
                  <select
                    ref={index === 0 ? firstFieldRef : undefined}
                    id={`${fieldId}-ingredient`}
                    className="field__input"
                    value={row.ingredientId}
                    disabled={pending}
                    aria-invalid={rowErrors.ingredient !== undefined || undefined}
                    aria-describedby={rowErrors.ingredient !== undefined ? `${fieldId}-ingredient-error` : undefined}
                    onChange={(event) => updateRow(index, { ingredientId: event.target.value })}
                  >
                    <option value="">{choicesLoad.data === null && !choicesError ? 'Loading ingredients…' : 'Choose an ingredient'}</option>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name} ({option.unit}){option.inactive ? ' · inactive' : ''}
                      </option>
                    ))}
                  </select>
                  {rowErrors.ingredient !== undefined ? (
                    <p id={`${fieldId}-ingredient-error`} className="field__error">
                      {rowErrors.ingredient}
                    </p>
                  ) : null}
                </div>
                <div className="field">
                  <label className="field__label" htmlFor={`${fieldId}-quantity`}>
                    Quantity per portion{ingredient ? ` (${ingredient.unit})` : ''}
                  </label>
                  <input
                    id={`${fieldId}-quantity`}
                    className="field__input"
                    type="number"
                    inputMode="decimal"
                    value={row.quantity}
                    readOnly={pending}
                    aria-invalid={rowErrors.quantity !== undefined || undefined}
                    aria-describedby={rowErrors.quantity !== undefined ? `${fieldId}-quantity-error` : undefined}
                    onChange={(event) => updateRow(index, { quantity: event.target.value })}
                  />
                  {rowErrors.quantity !== undefined ? (
                    <p id={`${fieldId}-quantity-error`} className="field__error">
                      {rowErrors.quantity}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn btn--outline-muted"
                  disabled={pending}
                  aria-label={`Remove ingredient ${index + 1}${ingredient ? ` (${ingredient.name})` : ''}`}
                  onClick={() => removeRow(index)}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>

        <button type="button" className="btn btn--outline" data-add-recipe-ingredient disabled={pending} onClick={addRow}>
          + Add ingredient
        </button>

        <div className="dialog__actions">
          <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
          <button ref={submitRef} type="submit" className="btn btn--primary" aria-disabled={pending || undefined}>
            {pending ? 'Publishing…' : `Publish v${nextVersion}`}
          </button>
        </div>
      </form>
    </dialog>
  );
}
