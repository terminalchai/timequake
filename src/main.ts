import './ui/styles.css';
import { commonZones, datasetA, datasetB } from './data/loader';
import { mountApp } from './ui/app';

const root = document.getElementById('app');
if (root) mountApp(root, { datasetA, datasetB, common: commonZones, autoplay: location.hash === '#demo' });
