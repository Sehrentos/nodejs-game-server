import './sprite.test.css';
import { tags } from './utils/seui.js';
import Observable from './utils/Observable.js';

const { p, h1, div, button, dialog, fragment, img,
	form, fieldset, legend, input, label,
} = tags;

// State
// we can use built-in router.state,
// but if we decied to not use router then,
// we can create Observable or State from seui.
// https://github.com/Sehrentos/seui?tab=readme-ov-file#4-reactive-state-with-observable
// https://github.com/Sehrentos/seui?tab=readme-ov-file#5-deep-reactive-state-with-state
const images = new Observable([
	{ src: '', alt: '', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-1.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-4.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-5.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-6.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-7.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-8.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-9.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-10.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-11.jpg', },
	{ src: 'https://yavuzceliker.github.io/sample-images/image-12.jpg', },
	{ src: '', alt: '', },
]);

function MainView() {
	return fragment(
		h1('Welcome!'),
		p('Sample grid page.'),
		FormSelectImage(),
		GridView({ cols: 4 }),
		DialogView({ id: 'load-image-dialog', src: '', alt: '' }),
	);
}

function DialogView({ id, src, alt }) {
	return dialog({ id },
		img({ src, alt }),
		button({ onclick: () => document.getElementById(id).close() }, 'Close'),
	);
}

function GridView({ cols = 4 /*, rows = 4*/ }) {
	const ui = div(
		{
			class: 'ui-grid',
			style: {
				gridTemplateColumns: ' 1fr'.repeat(cols).trim(),
			},
		},
		// ...items,
		...images.value.map((image, i) =>
			GridItem({ id: i, src: image.src, alt: image.alt || '' }),
		),
	);

	// get passed data from the router state
	//const user = router.state.value.data // Observable
	const unsubscribe = images.subscribe((currentImages, _prevImages) => {
		// console.log(`images changed:`, currentImages, _prevImages);
		// update UI GridItems
		ui.replaceChildren(
			...currentImages.map((image, i) =>
				GridItem({ id: i, src: image.src, alt: image.alt || '' }),
			),
		);
	});

	return ui;
}

function GridItem({ id, src = '', alt = '' }) {
	return div(
		{
			id: 'grid-item-' + id,
			class: 'ui-item',
			// optiona. for active toggle
			// onclick: toggleActive,
		},
		// div({ class: 'ui-title' }, 'This is title row 1.'),
		// div({ class: 'ui-desc' }, 'This is description.'),
		img({ src, alt }),
		div(
			{ class: 'flex centered' },
			button({ onclick: (e) => showImageDialog(e.target, src, alt) }, '🔍'),
			button({ onclick: () => alert('TODO: implement move image.') }, '🧭'),
			button({ onclick: () => alert('TODO: implement remove image.') }, '❌'),
		),
	);
}

/**
 * @param {HTMLButtonElement} target
 * @param {string} src
 * @param {string} alt
 */
function showImageDialog(target, src, alt) {
	/** @type {HTMLDialogElement} */
	const dialog = document.querySelector('dialog#load-image-dialog');
	const img = dialog.querySelector('img');
	img.src = src;
	img.alt = alt;
	dialog.showModal();
}

// optional. for active toggle
/** @param {MouseEvent} e */
function toggleActive(e) {
	// clicking button, will not toggle
	if (['BUTTON'].includes(e.target.tagName)) return;
	e.currentTarget.classList.toggle('active');
	e.currentTarget
		.closest('.ui-grid')
		?.querySelectorAll('.ui-item')
		?.forEach((element) => {
			if (element !== e.currentTarget) element.classList.remove('active');
		});
}

// Convert the image to a base64 string
// returns Promise<string | ArrayBuffer | Blob(asBlob=true)>
const convert = (file, asBlob = false) => new Promise(async (resolve, reject) => {
	const fileReader = new FileReader()
	if (!fileReader || !file) {
		return reject('No file provided')
	}
	fileReader.readAsDataURL(file)
	fileReader.onload = () => {
		// return as Base64 String
		if (!asBlob) return resolve(fileReader.result)
		// return as blob
		const blob = new Blob([new Uint8Array(fileReader.result /*as ArrayBuffer*/)])
		const blobURL = URL.createObjectURL(blob)
		resolve(blobURL)
	}
	fileReader.onerror = (error) => reject(error)
})

function FormSelectImage() {
	const upload = (target) => new Promise(async (resolve, reject) => {
		// use specific target or fallback to querySelector
		const filePicker = target || document.querySelector('input#select-image[type="file"]')
		if (!filePicker || !filePicker.files || filePicker.files.length <= 0) {
			return reject('No file selected')
		}

		for (const file of filePicker.files) {
			//console.log('file:', file)

			// limit image size
			if (file.size > 10485760) {
				return reject(`Image: ${file.name} is too big (max. 10 Mb)`);
			}
			// convert file to Base64 String or Blob
			const str = await convert(file, false)

			// save state
			// find an empty slot in the state.images array and fill it with the new image,
			// if no empty slot, push to the end of the array
			const i = images.value.findIndex((image) => !image.src)
			const arrImages = [...images.value]
			if (i >= 0) {
				arrImages[i] = { src: str, alt: file.name }
			} else {
				arrImages.push({ src: str, alt: file.name })
			}
			// notify subscribers about the change
			images.update(arrImages)
		}

		resolve()
	})

	return div({ class: 'ui-form' },
		form({
			id: "form-select-image",
			autocomplete: "off",
			onsubmit: (e) => e.preventDefault(),
			onchange: async (e) => {
				try {
					// not defined action on the target element
					if (!e.target || e.target.id !== 'select-image') return;
					// process input type file upload
					await upload(e.target)
				} catch (ex) {
					console.error('form.onChange', ex.message || ex)
				}
			}
		},
			fieldset(
				legend(label({ for: "select-image" }, "Select an image or take picture (if supported)")),
				//V1 <input id="select-image" type="file" accept="image/x-png,image/jpeg,image/gif" multiple />-->
				//V2<input id="select-image" type="file" accept="capture=environment,image/jpeg" />-->
				input({ id: "select-image", type: "file", accept: "image/jpeg;capture=camera" })
			),
			fieldset(
				legend("Image result:"),
				img({ id: 'select-image-result', src: '', alt: '' }),
			)
		)
	)
}

// render the app
document.body.appendChild(MainView())
