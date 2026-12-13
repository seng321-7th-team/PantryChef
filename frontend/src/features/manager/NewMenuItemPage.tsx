import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { InventoryService } from '../../api/inventoryService';
import type { MenuService } from '../../api/menuService';
import type { RecipesService } from '../../api/recipesService';
import type { MenuItem, MenuItemCreate } from '../../api/types';
import { Banner } from '../../components/Banner';
import { StateMessage } from '../../components/StateMessage';
import { href } from '../../navigation/routes';
import { describeLoadError } from './loadErrors';
import {
  describeCreateFailure,
  EMPTY_MENU_ITEM_FORM,
  firstInvalidMenuItemField,
  formatPrice,
  toMenuItemCreate,
  validateMenuItemForm,
  type FormNotice,
  type MenuItemField,
  type MenuItemFieldErrors,
  type MenuItemFormValues,
} from './menuItemForm';
import {
  firstInvalidRecipeField,
  hasErrors,
  INGREDIENT_NOT_ACTIVE,
  loadIngredientChoices,
  newRowKey,
  validateRecipeRows,
  type RecipeFormErrors,
  type RecipeRow,
  type RowErrors,
} from './recipeForm';
import { useLoadedPage } from './useLoadedPage';

const RECIPES_PATH = '/manager/recipes';
const plainNumber = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 3 });

function goToRecipes() {
  window.location.hash = href(RECIPES_PATH);
}

interface NewMenuItemPageProps {
  recipes: RecipesService;
  /** Needs `createMenuItem`; without it (or without `inventory`) the screen says it isn't connected. */
  menu: MenuService | null;
  /** Source of the active ingredients a line may use (`GET /inventory?active=true`). */
  inventory: InventoryService | null;
}

/**
 * scr-06c, scr-06f and scr-06e in http mode: New menu item creates a menu item with its initial
 * recipe (`POST /menu-items`, version 1); the result shows the saved item and its recipe
 * (`GET /recipes/{menuItemId}`), with Back to recipes (scr-06h) and New menu item.
 */
export function NewMenuItemPage({ recipes, menu, inventory }: NewMenuItemPageProps) {
  const [created, setCreated] = useState<MenuItem | null>(null);
  const [formKey, setFormKey] = useState(0);
  const createMenuItem = menu?.createMenuItem?.bind(menu);

  if (!createMenuItem || !inventory) {
    return (
      <main className="page">
        <StateMessage
          tone="neutral"
          title="New menu item isn't connected in this build."
          action={
            <a className="btn btn--outline-quiet state-message__link" href={href(RECIPES_PATH)}>
              Back to recipes
            </a>
          }
        />
      </main>
    );
  }

  if (created) {
    return (
      <MenuItemCreated
        item={created}
        recipes={recipes}
        onNew={() => {
          setCreated(null);
          setFormKey((key) => key + 1);
        }}
      />
    );
  }
  return <NewMenuItemForm key={formKey} createMenuItem={createMenuItem} inventory={inventory} onCreated={setCreated} />;
}

interface NewMenuItemFormProps {
  createMenuItem: (input: MenuItemCreate) => Promise<MenuItem>;
  inventory: InventoryService;
  onCreated: (item: MenuItem) => void;
}

/**
 * scr-06c and scr-06f: Menu details and Initial recipe. Active is fixed to Yes (the body sends
 * `active: true`). The lines follow Edit recipe: active ingredients only, each once, at least one
 * line, a quantity per portion greater than 0. While the request runs the fields are read-only, the
 * buttons do nothing and a second submit is ignored; entered values stay after an error.
 */
function NewMenuItemForm({ createMenuItem, inventory, onCreated }: NewMenuItemFormProps) {
  const id = useId();
  const pendingRef = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [values, setValues] = useState<MenuItemFormValues>(EMPTY_MENU_ITEM_FORM);
  const [fieldErrors, setFieldErrors] = useState<MenuItemFieldErrors>({});
  const [rows, setRows] = useState<RecipeRow[]>(() => [{ key: newRowKey(), ingredientId: '', quantity: '' }]);
  const [recipeErrors, setRecipeErrors] = useState<RecipeFormErrors>({ rows: {} });
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [checkInactive, setCheckInactive] = useState(false);
  const [pending, setPending] = useState(false);
  const focusAfterRender = useRef<string | null>(null);

  const loadChoices = useCallback((signal: AbortSignal) => loadIngredientChoices(inventory, { signal }), [inventory]);
  const choicesLoad = useLoadedPage(loadChoices);
  const choices = useMemo(() => choicesLoad.data ?? [], [choicesLoad.data]);
  const choicesError = choicesLoad.error === null ? null : describeLoadError(choicesLoad.error, 'the ingredients');
  const known = useMemo(() => new Map(choices.map((choice) => [choice.id, choice])), [choices]);

  useEffect(() => {
    document.getElementById(`${id}-name`)?.focus();
  }, [id]);

  // Runs after every render: moves focus once the target is shown and editable again.
  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    document.getElementById(target)?.focus();
  });

  function change(field: MenuItemField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateRow(index: number, update: Partial<RecipeRow>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...update } : row)));
    setRecipeErrors((current) => {
      if (current.rows[index] === undefined) return current;
      const next = { ...current, rows: { ...current.rows } };
      delete next.rows[index];
      return next;
    });
  }

  function removeRow(index: number) {
    setRows((current) => current.filter((_, i) => i !== index));
    // Row errors are by index, so they no longer fit after a removal.
    setRecipeErrors({ rows: {} });
  }

  function addRow() {
    const key = newRowKey();
    setRows((current) => [...current, { key, ingredientId: '', quantity: '' }]);
    setRecipeErrors((current) => ({ rows: current.rows }));
    focusAfterRender.current = `${id}-${key}-ingredient`;
  }

  /** The client's errors plus, after `INGREDIENT_INACTIVE`, lines whose ingredient isn't active now. */
  function rowError(index: number, row: RecipeRow): RowErrors {
    const own = recipeErrors.rows[index] ?? {};
    if (checkInactive && choicesLoad.data !== null && row.ingredientId !== '' && !known.has(row.ingredientId) && own.ingredient === undefined) {
      return { ...own, ingredient: INGREDIENT_NOT_ACTIVE };
    }
    return own;
  }

  /** The id of the first field with an error, in the order of the form. */
  function firstErrorId(fields: MenuItemFieldErrors, recipe: RecipeFormErrors): string | null {
    const field = firstInvalidMenuItemField(fields);
    if (field) return `${id}-${field}`;
    const line = firstInvalidRecipeField(recipe);
    if (line?.field === 'form') return `${id}-add-ingredient`;
    if (line) {
      const row = rows[line.rowIndex];
      return row ? `${id}-${row.key}-${line.field}` : null;
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    setNotice(null);
    const fields = validateMenuItemForm(values);
    const choicesReady = choicesLoad.data !== null && !choicesLoad.loading && choicesLoad.error === null;
    const recipe = validateRecipeRows(rows, choicesReady ? { activeIngredientIds: new Set(known.keys()) } : {});
    if (firstInvalidMenuItemField(fields) || hasErrors(recipe)) {
      setFieldErrors(fields);
      setRecipeErrors(recipe);
      focusAfterRender.current = firstErrorId(fields, recipe);
      return;
    }
    setFieldErrors({});
    setRecipeErrors({ rows: {} });
    setCheckInactive(false);
    pendingRef.current = true;
    setPending(true);
    try {
      const item = await createMenuItem(toMenuItemCreate(values, rows));
      pendingRef.current = false;
      onCreated(item);
    } catch (error) {
      pendingRef.current = false;
      setPending(false);
      const failure = describeCreateFailure(error);
      setFieldErrors(failure.fields);
      setRecipeErrors(failure.recipe);
      setNotice(failure.notice ?? null);
      if (failure.inactive) {
        setCheckInactive(true);
        choicesLoad.retry();
      }
      focusAfterRender.current = firstErrorId(failure.fields, failure.recipe) ?? submitRef.current?.id ?? null;
    }
  }

  function describedBy(field: MenuItemField, hint: boolean) {
    const ids = [hint ? `${id}-${field}-hint` : null, fieldErrors[field] !== undefined ? `${id}-${field}-error` : null].filter(Boolean);
    return ids.length > 0 ? ids.join(' ') : undefined;
  }

  function fieldError(field: MenuItemField) {
    const message = fieldErrors[field];
    return message === undefined ? null : (
      <p id={`${id}-${field}-error`} className="field__error">
        {message}
      </p>
    );
  }

  const used = new Set(rows.map((row) => row.ingredientId));

  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">New menu item</h1>
          <p className="page__subtitle">Create a menu item together with its initial recipe.</p>
        </div>
      </div>

      <form className="panel menu-item-form" noValidate aria-busy={pending} aria-label="New menu item" onSubmit={(event) => void handleSubmit(event)}>
        {notice ? <Banner role="alert" title={notice.title} detail={notice.detail} code={notice.code} /> : null}
        <div className="menu-item-form__columns">
          <section aria-labelledby={`${id}-details`}>
            <h2 id={`${id}-details`} className="panel__title menu-item-form__heading">
              Menu details
            </h2>
            <div className="field">
              <label className="field__label" htmlFor={`${id}-name`}>
                Name *
              </label>
              <input
                id={`${id}-name`}
                className="field__input"
                type="text"
                autoComplete="off"
                value={values.name}
                readOnly={pending}
                aria-required="true"
                aria-invalid={fieldErrors.name !== undefined || undefined}
                aria-describedby={describedBy('name', false)}
                onChange={(event) => change('name', event.target.value)}
              />
              {fieldError('name')}
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`${id}-price`}>
                Price (TRY) *
              </label>
              <input
                id={`${id}-price`}
                className="field__input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={values.price}
                readOnly={pending}
                aria-required="true"
                aria-invalid={fieldErrors.price !== undefined || undefined}
                aria-describedby={describedBy('price', false)}
                onChange={(event) => change('price', event.target.value)}
              />
              {fieldError('price')}
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`${id}-description`}>
                Description (optional)
              </label>
              <input
                id={`${id}-description`}
                className="field__input"
                type="text"
                autoComplete="off"
                value={values.description}
                readOnly={pending}
                aria-invalid={fieldErrors.description !== undefined || undefined}
                aria-describedby={describedBy('description', false)}
                onChange={(event) => change('description', event.target.value)}
              />
              {fieldError('description')}
            </div>
            <div className="field">
              <p className="menu-item-form__active">
                <span className="field__label">Active</span> <strong className="menu-item-form__yes">Yes</strong>
              </p>
              <p className="field__hint">Available for new orders when active.</p>
            </div>
          </section>

          <section aria-labelledby={`${id}-recipe`}>
            <h2 id={`${id}-recipe`} className="panel__title menu-item-form__heading">
              Initial recipe
            </h2>
            <p className="small muted">Quantities are for one portion. Use each active ingredient once.</p>
            {choicesError ? (
              <Banner role="alert" title={choicesError.title} detail={choicesError.detail} code={choicesError.code}>
                {choicesError.retry ? (
                  <button type="button" className="btn btn--outline-muted" onClick={choicesLoad.retry}>
                    Retry
                  </button>
                ) : null}
              </Banner>
            ) : null}
            {recipeErrors.form ? (
              <p id={`${id}-form-error`} className="field__error" role="alert">
                {recipeErrors.form}
              </p>
            ) : null}
            <ul className="recipe-edit__lines menu-item-form__lines" aria-label="Recipe lines">
              {rows.map((row, index) => {
                const errors = rowError(index, row);
                const ingredient = known.get(row.ingredientId);
                const fieldId = `${id}-${row.key}`;
                const options = choices.filter((choice) => choice.id === row.ingredientId || !used.has(choice.id));
                return (
                  <li key={row.key} className="recipe-edit__line menu-item-form__line">
                    <div className="field">
                      <label className="field__label" htmlFor={`${fieldId}-ingredient`}>
                        Ingredient {index + 1}
                      </label>
                      <select
                        id={`${fieldId}-ingredient`}
                        className="field__input"
                        value={row.ingredientId}
                        disabled={pending}
                        aria-invalid={errors.ingredient !== undefined || undefined}
                        aria-describedby={errors.ingredient !== undefined ? `${fieldId}-ingredient-error` : undefined}
                        onChange={(event) => updateRow(index, { ingredientId: event.target.value })}
                      >
                        <option value="">{choicesLoad.data === null && !choicesError ? 'Loading ingredients…' : 'Choose an ingredient'}</option>
                        {row.ingredientId !== '' && !ingredient ? <option value={row.ingredientId}>Inactive ingredient</option> : null}
                        {options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name} ({option.unit})
                          </option>
                        ))}
                      </select>
                      {errors.ingredient !== undefined ? (
                        <p id={`${fieldId}-ingredient-error`} className="field__error">
                          {errors.ingredient}
                        </p>
                      ) : null}
                    </div>
                    <div className="field">
                      <label className="field__label" htmlFor={`${fieldId}-quantity`}>
                        Quantity per portion
                      </label>
                      <input
                        id={`${fieldId}-quantity`}
                        className="field__input"
                        type="number"
                        inputMode="decimal"
                        value={row.quantity}
                        readOnly={pending}
                        aria-invalid={errors.quantity !== undefined || undefined}
                        aria-describedby={
                          [`${fieldId}-unit`, errors.quantity !== undefined ? `${fieldId}-quantity-error` : null].filter(Boolean).join(' ')
                        }
                        onChange={(event) => updateRow(index, { quantity: event.target.value })}
                      />
                      {errors.quantity !== undefined ? (
                        <p id={`${fieldId}-quantity-error`} className="field__error">
                          {errors.quantity}
                        </p>
                      ) : null}
                    </div>
                    <p id={`${fieldId}-unit`} className="menu-item-form__unit">
                      <span className="small muted">Unit</span> {ingredient ? ingredient.unit : '–'}
                    </p>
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
            <button id={`${id}-add-ingredient`} type="button" className="btn btn--outline" disabled={pending} onClick={addRow}>
              + Add ingredient
            </button>
            <p className="small muted menu-item-form__footnote">At least one ingredient is required. The initial recipe is version 1.</p>
          </section>
        </div>

        <div className="dialog__actions">
          <button type="button" className="btn btn--outline-muted" disabled={pending} onClick={goToRecipes}>
            Cancel
          </button>
          {/* aria-disabled keeps keyboard focus on the button while the request runs. */}
          <button id={`${id}-submit`} ref={submitRef} type="submit" className="btn btn--primary" aria-disabled={pending || undefined}>
            {pending ? 'Creating…' : 'Create menu item'}
          </button>
        </div>
      </form>
    </main>
  );
}

interface MenuItemCreatedProps {
  item: MenuItem;
  recipes: RecipesService;
  onNew: () => void;
}

/** scr-06e: the created item from the `201` answer and its initial recipe from `GET /recipes/{menuItemId}`. */
function MenuItemCreated({ item, recipes, onNew }: MenuItemCreatedProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadRecipe = useCallback((signal: AbortSignal) => recipes.getRecipe(item.id, { signal }), [recipes, item.id]);
  const recipe = useLoadedPage(loadRecipe);
  const recipeError = recipe.error === null ? null : describeLoadError(recipe.error, 'the initial recipe');

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  let recipeBody;
  if (recipe.data !== null) {
    recipeBody = (
      <>
        <h3 className="menu-item-created__recipe">Initial recipe - v{recipe.data.version}</h3>
        <ul className="menu-item-created__lines">
          {recipe.data.lines.map((line) => (
            <li key={line.ingredientId}>
              <span>{line.ingredientName}</span>{' '}
              <span>
                {plainNumber.format(line.quantity)} {line.unit} per portion
              </span>
            </li>
          ))}
        </ul>
      </>
    );
  } else if (recipeError !== null) {
    recipeBody = (
      <Banner role="alert" title={recipeError.title} detail={`The menu item was created. ${recipeError.detail}`} code={recipeError.code}>
        {recipeError.retry ? (
          <button type="button" className="btn btn--outline-muted" onClick={recipe.retry}>
            Retry
          </button>
        ) : null}
      </Banner>
    );
  } else {
    recipeBody = <p className="muted">Loading the initial recipe…</p>;
  }

  return (
    <main className="page">
      <div className="page__title-row">
        <div>
          <h1 className="page__title">Recipes</h1>
          <p className="page__subtitle">Menu items and their recipes.</p>
        </div>
      </div>
      <section className="panel menu-item-created" aria-labelledby="menu-item-created-title" aria-busy={recipe.loading}>
        <h2 id="menu-item-created-title" ref={headingRef} tabIndex={-1} className="panel__title panel__title--large">
          {item.name} <span className={`badge ${item.active ? 'badge--stock-ok' : 'badge--inactive'}`}>{item.active ? 'Active' : 'Archived'}</span>{' '}
          <span className="menu-item-created__price">{formatPrice(item.price)}</span>
        </h2>
        {item.description ? <p className="muted">{item.description}</p> : null}
        {recipeBody}
        <div className="page__actions">
          <a className="btn btn--outline" href={href(RECIPES_PATH)}>
            Back to recipes
          </a>
          <button type="button" className="btn btn--primary" onClick={onNew}>
            New menu item
          </button>
        </div>
      </section>
    </main>
  );
}
