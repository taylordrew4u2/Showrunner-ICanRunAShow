import { expect, test } from '@playwright/test';
import { emptyState, installFakeApi } from './support/fake-api.mjs';
import { createShow, daysFromNow, openSection, signUpAndOnboard } from './support/app';

/**
 * The announcement, composed from the booking.
 *
 * Worth an end-to-end test because the value is entirely in the assembly: the
 * caption has to carry the show's own details and the handles saved against the
 * bill, and it has to name whoever has no handle. A post that quietly drops
 * someone is the failure this is meant to prevent.
 */
test.describe('post copy', () => {
  test('writes the bill, the details and the handles, and names who is missing one', async ({
    page,
    context,
  }, testInfo) => {
    await installFakeApi(context, emptyState());

    await signUpAndOnboard(page);
    await createShow(page, 'Basement Comedy Hour');

    // One comic with a handle saved, one without.
    await page.locator('button').filter({ hasText: /^Contact details$/ }).click();
    await page.getByLabel('Performer name').fill('Mona Sable');
    await page.getByLabel('Instagram handle').fill('@monasable');
    await page.getByLabel('Email address', {exact:true}).fill('mona@example.com');
    await page.locator('button').filter({ hasText: /^Add$/ }).first().click();
    await expect(page.locator('.section-list')).toContainText('Mona Sable');

    await page.getByLabel('Performer name').fill('Dev Okonjo');
    await page.locator('button').filter({ hasText: /^Add$/ }).first().click();
    await expect(page.locator('.section-list')).toContainText('Dev Okonjo');

    await openSection(page, 'Basic Info');
    await page.getByLabel('Venue Name').fill('The Cellar');
    // The host is on the bill too, and the post used to leave them out.
    await page.locator('#show-host-input').fill('Jo Park');
    await page.locator('#show-host-input').blur();

    // Copy and email must remain available without expanding the lineup editor.
    await page.getByRole('navigation', {name:'Show sections'}).getByRole('button', {name:'Overview', exact:true}).click();
    await page.getByRole('button', {name: "Open Mona Sable's profile", exact:true}).click();
    await page.getByLabel('Walk-On Song', {exact:true}).fill('Opening track');
    await page.getByRole('button', {name:'Save Changes', exact:true}).click();
    await page.locator('.perf-profile__back').click();
    await page.getByRole('navigation', {name:'Show sections'}).getByRole('button', {name:'Overview', exact:true}).click();
    await expect(page.locator('.show-workspace__people')).toContainText('@monasable');
    await expect(page.locator('.show-workspace__people')).toContainText('Opening track');
    await expect(page.getByRole('link', {name:/Email all performers/})).toHaveAttribute('href', /bcc=mona%40example.com/);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: {writeText: async (value: string) => { sessionStorage.setItem('copied-text', value); }},
    }));
    await page.locator('.show-workspace__lineup-preview').screenshot({path:testInfo.outputPath('lineup-actions.png')});
    await page.getByRole('button', {name:'Post copy', exact:true}).click();

    const caption = page.locator('.announce__text');
    await expect(caption).toBeVisible();
    await expect(caption).toHaveValue(/BASEMENT COMEDY HOUR/);
    await expect(caption).toHaveValue(/The Cellar/);
    await expect(caption).toHaveValue(/Hosted by Jo Park/);
    await expect(caption).toHaveValue(/Mona Sable @monasable/);

    // The person with nothing saved is named, not silently left off.
    await expect(page.locator('.announce__missing')).toContainText('Dev Okonjo');

    // The venue has no Instagram saved, and a post has to tag it: nothing
    // copies until one is typed, right here, and it lands in the caption.
    await expect(page.locator('.announce__required')).toContainText("Add the venue's Instagram to copy this post.");
    await expect(page.getByRole('button', {name:'Copy tags (1)', exact:true})).toBeDisabled();
    await expect(page.getByRole('button', {name:'Copy everything', exact:true})).toBeDisabled();
    await page.locator('#announce-venue-social').fill('@thecellar.example');
    await expect(caption).toHaveValue(/The Cellar @thecellar\.example/);
    await expect(page.locator('.announce__required')).not.toContainText("Add the venue's Instagram");
    await page.getByRole('button', {name:'Copy tags (2)', exact:true}).click();
    expect(await page.evaluate(() => sessionStorage.getItem('copied-text'))).toBe('@thecellar.example @monasable');
    await caption.fill((await caption.inputValue()) + '\nSee you there!');
    await page.getByRole('button', {name:'Copy everything', exact:true}).click();
    expect(await page.evaluate(() => sessionStorage.getItem('copied-text'))).toBe(await caption.inputValue());
    // A denied clipboard still leaves editable text available to select and paste.
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable:true, value:{writeText:async () => {throw new Error('denied');}},
    }));
    await page.getByRole('button', {name:'Copy tags (2)', exact:true}).click();
    await expect(page.locator('.announce__failed')).toContainText("Couldn't reach the clipboard");

    // Typed in the post, saved with the show: Basic Info has it too.
    await page.locator('.announce').getByRole('button', {name:'Close', exact:true}).click();
    await openSection(page, 'Basic Info');
    await expect(page.getByLabel('Venue Instagram', { exact: true })).toHaveValue('@thecellar.example');
  });

  test('tags the venue from the Instagram typed beside its name, and says when there is none', async ({ page, context }) => {
    await installFakeApi(context, emptyState());
    await signUpAndOnboard(page);

    // On the New Show form, straight after the venue name, as a pasted profile link.
    await page.locator('button').filter({ hasText: /New Show/i }).first().click();
    await page.getByPlaceholder('Show name').fill('Upstairs Comedy Night');
    await page.locator('input[type=date]').fill(daysFromNow(10));
    await page.getByPlaceholder('Venue name').fill('The Room Upstairs');
    await page.getByLabel('Venue Instagram').fill('https://www.instagram.com/roomupstairs.example/');
    await page.locator('button').filter({ hasText: /^Save$/ }).last().click();
    await expect(page.getByRole('heading', { name: 'Upstairs Comedy Night', level: 1 })).toBeVisible();

    // Post copy is offered once there is a bill to post.
    await page.locator('#show-section-header-performers').click();
    await page.locator('button').filter({ hasText: /^Contact details$/ }).click();
    await page.getByLabel('Performer name').fill('Mona Sable');
    await page.getByLabel('Instagram handle').fill('@monasable');
    await page.locator('button').filter({ hasText: /^Add$/ }).first().click();
    await expect(page.locator('.section-list')).toContainText('Mona Sable');

    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: {writeText: async (value: string) => { sessionStorage.setItem('copied-text', value); }},
    }));
    const overview = page.getByRole('navigation', {name:'Show sections'}).getByRole('button', {name:'Overview', exact:true});
    const caption = page.locator('.announce__text');
    const openPost = async () => {
      await overview.click();
      await page.getByRole('button', {name:'Post copy', exact:true}).click();
      await expect(caption).toBeVisible();
    };
    const closePost = async () => {
      await page.locator('.announce').getByRole('button', {name:'Close', exact:true}).click();
      await expect(caption).toBeHidden();
    };

    // Next to the venue's name in the caption, and in the tags. Nothing to chase.
    await openPost();
    await expect(caption).toHaveValue(/The Room Upstairs @roomupstairs\.example/);
    await expect(page.locator('.announce__missing')).toHaveCount(0);
    await page.getByRole('button', {name:'Copy tags (2)', exact:true}).click();
    // The venue first, as the caption names it first.
    expect(await page.evaluate(() => sessionStorage.getItem('copied-text'))).toBe('@roomupstairs.example @monasable');
    await closePost();

    // The same field sits beside the venue name in Basic Info. Taken off, the
    // post says the venue is not tagged, where it used to say nothing.
    await openSection(page, 'Basic Info');
    const instagram = page.getByLabel('Venue Instagram');
    await expect(instagram).toHaveValue('https://www.instagram.com/roomupstairs.example/');
    await expect(page.getByRole('link', {name:'Open @roomupstairs.example'})).toBeVisible();
    await instagram.fill('');
    await instagram.blur();
    await openPost();
    await expect(caption).toHaveValue(/The Room Upstairs/);
    await expect(caption).not.toHaveValue(/@roomupstairs/);
    await expect(page.locator('.announce__missing')).toContainText('No Instagram saved for the venue, The Room Upstairs');
    // And nothing copies without it.
    await expect(page.getByRole('button', {name:'Copy tags (1)', exact:true})).toBeDisabled();
    await expect(page.getByRole('button', {name:'Copy everything', exact:true})).toBeDisabled();
    await closePost();

    // Typed as a bare handle this time, on the show itself.
    await openSection(page, 'Basic Info');
    await page.getByLabel('Venue Instagram').fill('upstairs.example');
    await page.getByLabel('Venue Instagram').blur();
    await openPost();
    await expect(caption).toHaveValue(/The Room Upstairs @upstairs\.example/);
    await expect(page.locator('.announce__missing')).toHaveCount(0);
    await page.getByRole('button', {name:'Copy everything', exact:true}).click();
    expect(await page.evaluate(() => sessionStorage.getItem('copied-text'))).toContain('The Room Upstairs @upstairs.example');
  });

  test('says so when the venue Instagram typed can’t be read, on the form and in the post', async ({ page, context }) => {
    await installFakeApi(context, emptyState());
    await signUpAndOnboard(page);

    // A link to one post, pasted where the profile goes.
    await page.locator('button').filter({ hasText: /New Show/i }).first().click();
    await page.getByPlaceholder('Show name').fill('Upstairs Comedy Night');
    await page.locator('input[type=date]').fill(daysFromNow(10));
    await page.getByPlaceholder('Venue name').fill('The Room Upstairs');
    const onForm = page.getByLabel('Venue Instagram', { exact: true });
    await expect(page.locator('.show-form__note')).toHaveCount(0);
    await onForm.fill('https://www.instagram.com/p/abc123/');
    await expect(page.locator('.show-form__note')).toContainText("doesn't read as a handle or a profile link");
    await page.locator('button').filter({ hasText: /^Save$/ }).last().click();
    await expect(page.getByRole('heading', { name: 'Upstairs Comedy Night', level: 1 })).toBeVisible();

    await page.locator('#show-section-header-performers').click();
    await page.locator('button').filter({ hasText: /^Contact details$/ }).click();
    await page.getByLabel('Performer name').fill('Mona Sable');
    await page.getByLabel('Instagram handle').fill('@monasable');
    await page.locator('button').filter({ hasText: /^Add$/ }).first().click();
    await expect(page.locator('.section-list')).toContainText('Mona Sable');

    const overview = page.getByRole('navigation', {name:'Show sections'}).getByRole('button', {name:'Overview', exact:true});
    const caption = page.locator('.announce__text');
    const openPost = async () => {
      await overview.click();
      await page.getByRole('button', {name:'Post copy', exact:true}).click();
      await expect(caption).toBeVisible();
    };
    const closePost = async () => {
      await page.locator('.announce').getByRole('button', {name:'Close', exact:true}).click();
      await expect(caption).toBeHidden();
    };

    // The post says what is wrong with it, not that none is saved.
    await openPost();
    await expect(caption).not.toHaveValue(/@p\b|abc123/);
    await expect(page.locator('.announce__missing')).toContainText("The venue's Instagram, “https://www.instagram.com/p/abc123/”, doesn't read as a handle or a profile link");
    await expect(page.locator('.announce__missing')).not.toContainText('No Instagram saved');
    await expect(page.getByRole('button', {name:'Copy tags (1)', exact:true})).toBeDisabled();
    await expect(page.locator('#announce-venue-note')).toContainText("doesn't read as a handle or a profile link");
    await closePost();

    // Basic Info says the same under the field, which is still named only "Venue Instagram".
    await openSection(page, 'Basic Info');
    const instagram = page.getByLabel('Venue Instagram', { exact: true });
    await expect(instagram).toHaveValue('https://www.instagram.com/p/abc123/');
    await expect(instagram).toHaveAccessibleDescription(/doesn't read as a handle or a profile link/);

    // The venue's website is not its handle either.
    await instagram.fill('roomupstairs.com');
    await instagram.blur();
    await expect(instagram).toHaveAccessibleDescription(/doesn't read as a handle or a profile link/);
    await expect(page.getByRole('link', {name:/Open @/})).toHaveCount(0);

    // Typed as a handle, the note goes and the venue is tagged.
    await instagram.fill('@roomupstairs.example');
    await instagram.blur();
    await expect(instagram).toHaveAccessibleDescription('');
    await expect(page.getByRole('link', {name:'Open @roomupstairs.example'})).toBeVisible();
    await openPost();
    await expect(caption).toHaveValue(/The Room Upstairs @roomupstairs\.example/);
    await expect(page.locator('.announce__missing')).toHaveCount(0);
  });
});
