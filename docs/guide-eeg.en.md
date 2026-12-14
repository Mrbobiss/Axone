# Your first EEG session

[Français](guide-eeg.fr.md) · [Installation](../README.en.md)

## Choose a recording

1. Enter *audition* on the home screen and press **Rechercher**. Axone searches NEMAR, Zenodo and the DataCite index. **Sources et mots-clés** lets you choose a repository or edit the translations. The index covers repositories including OpenNeuro, Figshare and Dryad. Shared DOIs and recognized NEMAR, OpenNeuro and Figshare versions are grouped. The count covers loaded records. A study published under unrelated identifiers can appear more than once.
2. Open **Consulter l’étude**. An external record links to the repository where authors list files and access conditions. Once downloaded, use **Importer mes fichiers** for supported file formats. For NEMAR, open the session record and use **Lire la notice en français** to translate the description locally. Entering a NEMAR identifier opens its record directly.
3. Select participant, session, task and recording. Expand the list to see required files and compare transfer size with the full study. A remote preview is available for compatible BrainVision recordings when the server supports range reads.
4. **Importer la sélection** starts a background transfer. **Sur mon PC** shows progress and offers interrupt/resume. A recording becomes available after file verification and indexing. Allow disk space for both originals and a local signal index.
5. **Importer un fichier** accepts FIF, EDF, BDF, BrainVision and EEGLAB. Include companion files or choose a BIDS folder. A recording without events still supports a spectrum. Scalp maps require usable electrode positions.

## Inspect, annotate and measure

Choose **Sur mon PC → Préparer mon expérience** on a local recording. Select a measurement, condition comparison, waveform search or Tiny decoding, then **Ouvrir les réglages**. The form carries over a suggested question. Keep it, refine it or write your own hypothesis. Check the time window, electrodes and conditions. For classical instruments, **Enregistrer le brouillon** saves a draft to **Expériences**. **Vérifier le protocole** shows how many trials are retained for an event-related comparison. **Lancer le protocole vérifié** computes the curves. **Expériences → Préparer une expérience EEG** takes you to the same recording chooser.

On the NEMAR study page, **Que puis-je tester avec cette étude ?** counts timed events and reads the applicable BIDS labels for the selected recording. Unexplained codes remain unnamed. Choose a question, explicitly import the recording and select **Sur mon PC → Reprendre ma question**. Already imported recordings open directly in the settings.

For Tiny, choose two repeated markers, channels and a window from 100 to 1,000 ms on an imported recording. Both methods use the same trials and classifier. Each of five chronological blocks from the recording is held out in turn. Both classes must occur in every block after exclusions. The optional control shuffles labels within each block. **Lancer les deux décodeurs** starts the local computation. A difference on one recording needs independent validation on other participants. This protocol requires sampling above 150 Hz. Missing positions can be excluded or explicitly estimated from a named standard montage. The result records estimated channels.

**Passages ressemblants** searches for windows whose waveform correlates with a chosen reference across the selected channels. It works without events or Tiny. Set the search region, inspect the ranked windows and revisit them on the trace. An artefact can also give a high correlation.

**Sur mon PC → Ouvrir dans Mesures** opens the recording. The single-channel and multichannel views share a timeline, cursor and acquisition markers. Head selections choose which traces to display. Analysis channels are configured in each protocol.

A **µV** is one millionth of a volt. Its value depends on the recording reference. A **sample** is a value acquired at one time point. At **200 Hz**, adjacent samples are **5 ms** apart. Vertical gain scales the display. Playback speed scales the rate of navigation. Event markers have the timing precision and latency of the acquisition system.

Select a segment on a trace and save an observation. Reopen that passage from the notebook or turn the observation into a protocol draft. Expand **Instruments et protocoles EEG classiques**, enter a hypothesis, choose an instrument, select channels and set the time window. The end time is exclusive. **Enregistrer le brouillon** saves the configuration. **Vérifier le protocole** checks feasibility. **Lancer le protocole vérifié** runs the analysis. Export the settings and values as JSON or save a Plotly figure as PNG.

For two evoked responses at one electrode, use **Modifier la période de lecture** to shade an interval in milliseconds relative to the event. Below the chart, **Ce que montre ton résultat** explains the mean difference, its direction and the limits of the observation. For the two tones in ERP CORE v1.1.1's MMN task, the report uses the study's published event definitions. Hover to read the difference at one instant.

| Instrument | What it measures and a limitation |
|---|---|
| Evoked potentials | Mean voltage in µV across trials aligned to events within each condition. Variable response timing can attenuate peaks. |
| Pre-stimulus analysis | Voltage before the event. Trial order, previous stimuli and existing filters can affect the result. |
| Spectrum | Welch power spectral density in µV²/Hz and integrated band power in µV². Segment duration limits frequency resolution. |
| Time–frequency | Morlet wavelet power across time. Incomplete edges are masked. An optional reference gives a change in dB. |
| Coherence | Frequency-specific association between two channels from 0 to 1. Volume conduction and a shared reference can inflate it. |
| Artefact detection | Flags windows based on amplitude, flatness and jumps. Inspect each flag in the signal. |
| Animated topography | Interpolated scalp voltage over time within the area covered by known electrodes. Values between sensors are estimates. A scalp map cannot identify a cortical source. |

Each instrument has a French explanation under **Comprendre cet instrument**. Before sharing exports, check the study’s terms. To back up the local laboratory, stop the service and copy the entire `stockage-local/` directory. Sealed validation records are kept separate from exploratory sources. [Third-party notices](../THIRD_PARTY.md)
