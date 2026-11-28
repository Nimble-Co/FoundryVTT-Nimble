export interface SheetPortraitProps {
	/** the actor image and name, the image settings (px and %), and the label of the change button */
	view: {
		img: string;
		name: string;
		portrait: { x: number; y: number; scale: number };
		text: { changePortrait: string };
	};
	/** `rail`: the frame at the top of the rail; `header`: the tile of the narrow header */
	form: 'rail' | 'header';
	/** shows the change-portrait button (edit mode); Shift skips the Tokenizer */
	onChangePortrait?: (skipTokenizer: boolean) => void;
}
