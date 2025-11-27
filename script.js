document.addEventListener('DOMContentLoaded', () => {
    // --- Leaflet Map Initialization ---
    const map = L.map('map').setView([28.0, 86.0], 7); // Default view (e.g., Himalayas)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    let currentMarker = null; // To keep track of the current marker on the map
    let geoJsonLayer = null; // To keep track of any GeoJSON layer from results

    // Update form fields when map is clicked
    map.on('click', function(e) {
        const lat = e.latlng.lat.toFixed(6);
        const lon = e.latlng.lng.toFixed(6);
        document.getElementById('latitude').value = lat;
        document.getElementById('longitude').value = lon;

        if (currentMarker) {
            map.removeLayer(currentMarker);
        }
        currentMarker = L.marker([lat, lon]).addTo(map)
            .bindPopup(`Selected: ${lat}, ${lon}`)
            .openPopup();
        map.setView([lat, lon], 10); // Zoom in on selected point
    });

    // --- Form Submission ---
    const form = document.getElementById('glofForm');
    const resultsArea = document.getElementById('resultsArea');
    const errorArea = document.getElementById('errorArea');
    const loadingIndicator = document.getElementById('loadingIndicator');
    const latInput = document.getElementById('latitude');
    const lonInput = document.getElementById('longitude');

    form.addEventListener('submit', async (event) => {
        event.preventDefault(); // Prevent default form submission

        const latitude = parseFloat(latInput.value);
        const longitude = parseFloat(lonInput.value);

        if (isNaN(latitude) || isNaN(longitude)) {
            displayError("Please enter valid latitude and longitude.");
            return;
        }

        // Update marker if form is submitted with new coords not from map click
        if (currentMarker) {
            map.removeLayer(currentMarker);
        }
        currentMarker = L.marker([latitude, longitude]).addTo(map)
            .bindPopup(`Analyzing: ${latitude}, ${longitude}`)
            .openPopup();
        map.setView([latitude, longitude], 10);

        // Show loading, hide previous results/errors
        loadingIndicator.style.display = 'block';
        resultsArea.innerHTML = '<p>Results will appear here.</p>';
        resultsArea.style.display = 'none';
        errorArea.style.display = 'none';
        if (geoJsonLayer) {
            map.removeLayer(geoJsonLayer); // Remove previous GeoJSON
            geoJsonLayer = null;
        }

        try {
            // --- API Call to Flask Backend ---
            // Updated to match the Python backend endpoint
            const response = await fetch('http://127.0.0.1:5000/predict', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ lat: latitude, lon: longitude }),
            });

            loadingIndicator.style.display = 'none';

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({ error: "Unknown server error" }));
                throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
            }

            const data = await response.json();
            displayResults(data);

        } catch (error) {
            loadingIndicator.style.display = 'none';
            console.error('Error fetching GLOF data:', error);
            displayError(`Error: ${error.message}`);
        }
    });

    function displayResults(data) {
        resultsArea.style.display = 'block';
        errorArea.style.display = 'none';

        // Convert prediction to risk level and probability
        const riskInfo = interpretPrediction(data.prediction);
        
        let html = `<div class="result-item">
                        <strong>Risk Level:</strong>
                        <span class="badge badge-${getRiskBadgeClass(riskInfo.risk_level)}">${riskInfo.risk_level}</span>
                    </div>`;
        
        html += `<div class="result-item">
                    <strong>Probability:</strong>
                    <span>${(riskInfo.probability * 100).toFixed(1)}%</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Lake Area:</strong>
                    <span>${data.lake_area_km2} km²</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Elevation Range:</strong>
                    <span>${data.dem_stats.zmin_m}m - ${data.dem_stats.zmax_m}m</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Mean Elevation:</strong>
                    <span>${data.dem_stats.zmean_m}m</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Elevation Difference:</strong>
                    <span>${data.dem_stats.elevation_diff_m}m</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Mean Slope:</strong>
                    <span>${data.dem_stats.mean_slope_deg}°</span>
                 </div>`;
        
        html += `<div class="result-item">
                    <strong>Analysis Details:</strong>
                    <span style="text-align: right;">${riskInfo.message}</span>
                 </div>`;

        resultsArea.innerHTML = html;

        // Create a simple circular buffer around the point to show analyzed area
        if (geoJsonLayer) {
            map.removeLayer(geoJsonLayer);
            geoJsonLayer = null;
        }
        
        // Create a circle to represent the analyzed area (approximate)
        const analysisRadius = 5000; // 5km radius (approximate based on 0.045 degree buffer)
        geoJsonLayer = L.circle([data.latitude, data.longitude], {
            color: getRiskColor(riskInfo.risk_level),
            weight: 2.5,
            opacity: 0.8,
            fillOpacity: 0.2,
            radius: analysisRadius
        }).bindPopup(`Analysis Area<br/>Risk: ${riskInfo.risk_level}<br/>Lake Area: ${data.lake_area_km2} km²`).addTo(map);
    }

    function displayError(message) {
        errorArea.textContent = message;
        errorArea.style.display = 'block';
        resultsArea.style.display = 'none';
    }

    function getRiskBadgeClass(riskLevel) {
        if (!riskLevel) return 'secondary';
        switch (riskLevel.toLowerCase()) {
            case 'high': return 'danger';
            case 'medium': return 'warning';
            case 'low': return 'success';
            default: return 'info';
        }
    }

    function getRiskColor(riskLevel) {
        switch (riskLevel.toLowerCase()) {
            case 'high': return "#e74c3c"; // Red
            case 'medium': return "#f39c12"; // Orange
            case 'low': return "#27ae60"; // Green
            default: return "#3498db"; // Blue
        }
    }

    function interpretPrediction(prediction) {
        // Convert binary prediction to risk assessment
        // This is a simple interpretation - you may want to adjust based on your model
        if (prediction === 1) {
            return {
                risk_level: "High",
                probability: 0.85,
                message: "High GLOF risk detected. Lake characteristics indicate potential for glacial lake outburst flooding. Consider monitoring and risk mitigation measures."
            };
        } else {
            return {
                risk_level: "Low",
                probability: 0.15,
                message: "Low GLOF risk detected. Current lake characteristics suggest minimal risk of glacial lake outburst flooding under normal conditions."
            };
        }
    }

    // Helper function to create more detailed risk assessment based on actual data
    function createDetailedRiskAssessment(data) {
        const { lake_area_km2, dem_stats, prediction } = data;
        let riskFactors = [];
        let riskScore = 0;

        // Analyze lake area
        if (lake_area_km2 > 1.0) {
            riskFactors.push("Large lake area");
            riskScore += 0.3;
        } else if (lake_area_km2 > 0.5) {
            riskFactors.push("Moderate lake area");
            riskScore += 0.2;
        }

        // Analyze elevation difference
        if (dem_stats.elevation_diff_m > 1000) {
            riskFactors.push("High elevation gradient");
            riskScore += 0.3;
        } else if (dem_stats.elevation_diff_m > 500) {
            riskFactors.push("Moderate elevation gradient");
            riskScore += 0.2;
        }

        // Analyze slope
        if (dem_stats.mean_slope_deg > 30) {
            riskFactors.push("Steep terrain");
            riskScore += 0.2;
        } else if (dem_stats.mean_slope_deg > 15) {
            riskFactors.push("Moderate slope");
            riskScore += 0.1;
        }

        // Analyze elevation (higher elevation lakes may be more unstable)
        if (dem_stats.zmean_m > 4000) {
            riskFactors.push("High altitude location");
            riskScore += 0.2;
        }

        // Determine risk level based on model prediction and risk score
        let risk_level, probability, message;
        
        if (prediction === 1 || riskScore > 0.6) {
            risk_level = "High";
            probability = Math.min(0.7 + riskScore * 0.3, 0.95);
            message = `High GLOF risk identified. Key factors: ${riskFactors.join(', ')}. Recommend detailed assessment and monitoring.`;
        } else if (riskScore > 0.3) {
            risk_level = "Medium";
            probability = 0.3 + riskScore * 0.4;
            message = `Moderate GLOF risk. Factors of concern: ${riskFactors.join(', ')}. Consider periodic monitoring.`;
        } else {
            risk_level = "Low";
            probability = Math.max(0.05, riskScore * 0.3);
            message = riskFactors.length > 0 ? 
                `Low GLOF risk with some factors to monitor: ${riskFactors.join(', ')}.` :
                "Low GLOF risk. Lake characteristics indicate stable conditions.";
        }

        return { risk_level, probability, message };
    }

    // You can optionally use the more detailed assessment by replacing the simple interpretation
    // Just replace the interpretPrediction function call in displayResults with:
    // const riskInfo = createDetailedRiskAssessment(data);
});