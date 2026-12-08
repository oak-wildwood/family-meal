import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DraftStore } from '../drafts/draft-store';
import { EditRecipePage, editProblem } from './edit-recipe-page';

describe('EditRecipePage', () => {
  async function render(editRecipe: (slug: string) => Promise<string>) {
    TestBed.configureTestingModule({
      imports: [EditRecipePage],
      providers: [provideRouter([]), { provide: DraftStore, useValue: { editRecipe } }],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(EditRecipePage);
    fixture.componentRef.setInput('slug', 'test-soup');
    await fixture.whenStable();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, navigate };
  }

  it('opens the recipe as a draft and goes to it', async () => {
    const editRecipe = vi.fn(async () => 'draft-9');
    const { navigate } = await render(editRecipe);
    expect(editRecipe).toHaveBeenCalledWith('test-soup');
    expect(navigate).toHaveBeenCalledWith(['/admin/drafts', 'draft-9'], { replaceUrl: true });
  });

  it('says why when the recipe can’t be opened', async () => {
    const { el, navigate } = await render(async () => {
      throw new HttpErrorResponse({ status: 400, error: { hint: 'not_admin' } });
    });
    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Only an admin');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/recipes/test-soup');
  });
});

describe('editProblem', () => {
  it('names a missing recipe and being offline', () => {
    expect(
      editProblem(new HttpErrorResponse({ status: 400, error: { hint: 'recipe_not_found' } })),
    ).toContain('no recipe');
    expect(editProblem(new HttpErrorResponse({ status: 0 }))).toContain('offline');
    expect(editProblem(new Error('x'))).toContain('Try again');
  });
});
