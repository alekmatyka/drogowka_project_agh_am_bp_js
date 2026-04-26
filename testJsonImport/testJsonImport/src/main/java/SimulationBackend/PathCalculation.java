package SimulationBackend;

import org.example.DataModel.JunctionNode;

import java.util.*;

public class PathCalculation {
    ArrayList<JunctionNode> G;

    public  PathCalculation(ArrayList<JunctionNode> nodes){
        this.G = nodes;
    }

    //Djikstra narazie potem sie zobaczy, proponuje współbieżną Djiskrę jak w google maps
    public ArrayList<JunctionNode> CalculatePath(JunctionNode start, JunctionNode end){
        Map<JunctionNode, Double> distances = new HashMap<>(); // "długości do danego"
        Map<JunctionNode, JunctionNode> parents = new HashMap<>();
        List<JunctionNode> unvisited = new ArrayList<>();

        for (JunctionNode n : G) {
            distances.put(n, Double.MAX_VALUE);
        }

        distances.put(start, 0.0);
        unvisited.add(start);

        while (!unvisited.isEmpty()) {
            unvisited.sort(Comparator.comparingDouble(n -> distances.get(n)));
            JunctionNode current = unvisited.remove(0);

            if (current.equals(end)) break;

            for (JunctionNode neighbor : current.getOutgoingNodes()) {
                double weight = 1.0; // tymczasowa waga łatwa do aktualizacji
                double newDist = distances.get(current) + weight;

                if (newDist < distances.get(neighbor)) {
                    distances.put(neighbor, newDist);
                    parents.put(neighbor, current);

                    if (!unvisited.contains(neighbor)) {
                        unvisited.add(neighbor);
                    }
                }
            }
        }

        // odtworzenie ścieżki
        ArrayList<JunctionNode> path = new ArrayList<>();
        JunctionNode temp = end;

        while (temp != null) {
            path.add(temp);
            temp = parents.get(temp);
        }
        Collections.reverse(path);

        // Jeśli pierwszy element to nie start, znaczy że drogi nie ma
        if (path.isEmpty() || !path.get(0).equals(start)) {
            return new ArrayList<>();
        }

        return path;
    }
}


